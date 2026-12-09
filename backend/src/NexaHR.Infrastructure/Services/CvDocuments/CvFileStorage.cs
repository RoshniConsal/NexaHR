using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Security.AccessControl;
using System.Security.Principal;
using Microsoft.Win32.SafeHandles;
using System.Security.Cryptography;
using NexaHR.Application.Interfaces.CvDocuments;

namespace NexaHR.Infrastructure.Services.CvDocuments;

public sealed class CvFileStorage : ICvFileStorage
{
    private const long MaxFileSize = 5 * 1024 * 1024;
    private const UnixFileMode PrivateFileMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
    private const UnixFileMode PrivateDirectoryMode = PrivateFileMode | UnixFileMode.UserExecute;
    private const UnixFileMode UntrustedWrite = UnixFileMode.GroupWrite | UnixFileMode.OtherWrite;
    private const UnixFileMode SpecialPermissions = UnixFileMode.SetUser | UnixFileMode.SetGroup | UnixFileMode.StickyBit;
    private const ushort LinuxTypeMask = 0xf000;
    private const ushort LinuxDirectory = 0x4000;
    private const ushort LinuxRegularFile = 0x8000;

    private const int LinuxCurrentDirectory = -100;
    private const int LinuxMissingEntry = 2;
    private const int LinuxAlreadyExists = 17;
    private const int LinuxInvalidArgument = 22;
    private const int LinuxNotImplemented = 38;
    private const int LinuxOperationNotSupported = 95;
    private const uint LinuxMetadataFields = 0x110f; // Type, mode, link count, UID, inode, mount ID.

    internal const string UploadCleanupFailureKey = "NexaHR.CvStorage.CleanupFailed";

    private readonly string _profile;
    private readonly string _applicationDirectory;
    private readonly string _root;
    private readonly string _quarantineDirectory;
    private readonly string _cleanDirectory;
    private readonly SecurityIdentifier? _windowsOwner;
    private readonly uint _linuxOwner;

    public CvFileStorage()
        : this(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile))
    {
    }

    internal CvFileStorage(string profile)
    {
        if (string.IsNullOrWhiteSpace(profile) || !Path.IsPathFullyQualified(profile))
            throw new InvalidOperationException("Private CV storage is unavailable.");

        _profile = Path.TrimEndingDirectorySeparator(Path.GetFullPath(profile));
        _applicationDirectory = Path.Combine(_profile, ".nexahr");
        _root = Path.Combine(_applicationDirectory, "private-cv");
        _quarantineDirectory = Path.Combine(_root, "quarantine");
        _cleanDirectory = Path.Combine(_root, "clean");

        if (OperatingSystem.IsWindows())
            _windowsOwner = GetWindowsOwner();
        else if (OperatingSystem.IsLinux())
            _linuxOwner = GetEffectiveUserId();
        else
            throw new PlatformNotSupportedException("Private CV storage requires Linux or Windows.");

        ValidateDirectories(create: true);
    }

    public async Task<CvStoredFile> SaveToQuarantineAsync(
        Stream content,
        CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(content);

        var storageKey = Guid.NewGuid().ToString("N");

        var path = GetQuarantinePath(storageKey);

        long totalBytes = 0;
        var created = false;

        using var hash = IncrementalHash.CreateHash(
            HashAlgorithmName.SHA256);

        try
        {
            await using (var destination = CreatePrivateFile(path))
            {
                created = true;
                if (OperatingSystem.IsLinux())
                    File.SetUnixFileMode(destination.SafeFileHandle, PrivateFileMode);

                var buffer = new byte[81920];

                while (true)
                {
                    var read = await content.ReadAsync(
                        buffer.AsMemory(),
                        cancellationToken);

                    if (read == 0)
                        break;

                    totalBytes += read;

                    if (totalBytes > MaxFileSize)
                    {
                        throw new InvalidDataException(
                            "CV file exceeds 5 MB.");
                    }

                    hash.AppendData(buffer, 0, read);

                    await destination.WriteAsync(
                        buffer.AsMemory(0, read),
                        cancellationToken);
                }

                if (totalBytes == 0)
                {
                    throw new InvalidDataException(
                        "CV file is empty.");
                }

                await destination.FlushAsync(
                    cancellationToken);
            }

            ValidateFile(path, ValidateDirectories(), allowMissing: false);

            return new CvStoredFile
            {
                StorageKey = storageKey,
                SizeBytes = totalBytes,
                Sha256Hash = Convert.ToHexString(
                    hash.GetHashAndReset())
            };
        }
        catch (Exception uploadFailure)
        {
            if (created)
            {
                try
                {
                    var mountId = ValidateDirectories();
                    if (ValidateFile(path, mountId, allowMissing: true, partialUpload: true))
                        File.Delete(path);
                }
                catch (Exception)
                {
                    try
                    {
                        uploadFailure.Data[UploadCleanupFailureKey] = true;
                    }
                    catch (Exception)
                    {
                        // Some exceptions expose a read-only Data dictionary.
                    }

                    ReportCleanupFailure("A partial CV upload could not be safely cleaned up.");
                }
            }

            throw;
        }
    }

    public string GetQuarantinePath(string storageKey)
    {
        var path = GetPath(_quarantineDirectory, storageKey);
        ValidateFile(path, ValidateDirectories(), allowMissing: true);
        return path;
    }

    public void PromoteToClean(string storageKey)
    {
        var source = GetPath(_quarantineDirectory, storageKey);
        var destination = GetPath(_cleanDirectory, storageKey);
        var mountId = ValidateDirectories();
        ValidateFile(source, mountId, allowMissing: false);
        ValidateFile(destination, mountId, allowMissing: true);

        if (OperatingSystem.IsLinux())
        {
            if (!TryRenameLinuxNoReplace(source, destination))
                throw new IOException("The clean CV destination already exists.");
        }
        else
        {
            File.Move(source, destination, overwrite: false);
        }
    }

    public Stream OpenCleanRead(string storageKey)
    {
        var path = GetPath(_cleanDirectory, storageKey);
        ValidateFile(path, ValidateDirectories(), allowMissing: false);

        return new FileStream(
            path,
            FileMode.Open,
            FileAccess.Read,
            FileShare.Read,
            bufferSize: 81920,
            useAsync: true);
    }

    public void Delete(string storageKey)
    {
        var quarantine = GetPath(_quarantineDirectory, storageKey);
        var clean = GetPath(_cleanDirectory, storageKey);
        var mountId = ValidateDirectories();
        var quarantineExists = ValidateFile(quarantine, mountId, allowMissing: true);
        var cleanExists = ValidateFile(clean, mountId, allowMissing: true);

        if (quarantineExists)
            File.Delete(quarantine);
        if (cleanExists)
            File.Delete(clean);
    }

    private static void ReportCleanupFailure(string message)
    {
        try
        {
            Trace.TraceWarning(message);
        }
        catch (Exception)
        {
            // A failing trace listener must not replace the original operation error.
        }
    }

    private static string GetPath(string directory, string storageKey)
    {
        if (storageKey is not { Length: 32 } ||
            !storageKey.All(char.IsAsciiHexDigit) ||
            !Guid.TryParseExact(storageKey, "N", out var id) || id == Guid.Empty)
        {
            throw new ArgumentException("Invalid CV storage key.", nameof(storageKey));
        }

        return Path.Combine(directory, storageKey);
    }

    private FileStream CreatePrivateFile(string path)
    {
        if (OperatingSystem.IsWindows())
        {
            var security = new FileSecurity();
            SetPrivateWindowsSecurity(security);
            return new FileInfo(path).Create(FileMode.CreateNew, FileSystemRights.Write,
                FileShare.None, 81920, FileOptions.Asynchronous, security);
        }

        return new FileStream(path, new FileStreamOptions
        {
            Mode = FileMode.CreateNew,
            Access = FileAccess.Write,
            Share = FileShare.None,
            Options = FileOptions.Asynchronous,
            UnixCreateMode = PrivateFileMode
        });
    }

    private ulong ValidateDirectories(bool create = false)
    {
        // The validator and scanner reopen a pathname. Every ancestor must
        // prevent other unprivileged accounts from replacing the checked entries.
        var ancestors = new Stack<DirectoryInfo>();
        for (var directory = new DirectoryInfo(_profile); directory is not null; directory = directory.Parent)
            ancestors.Push(directory);

        ulong mountId = 0;
        if (OperatingSystem.IsWindows())
        {
            var volume = ancestors.Peek().FullName;
            if (volume.Length != 3 || volume[1] != ':')
                throw UnsafeStorage();

            var drive = new DriveInfo(volume);
            if (drive.DriveType != DriveType.Fixed || drive.DriveFormat != "NTFS")
                throw UnsafeStorage();

            while (ancestors.TryPop(out var ancestor))
                ValidateWindowsDirectory(ancestor, isProfile: ancestors.Count == 0, managed: false);
        }
        else
        {
            while (ancestors.TryPop(out var ancestor))
            {
                var metadata = ReadLinuxMetadata(ancestor.FullName) ?? throw UnsafeStorage();
                var isProfile = ancestors.Count == 0;
                var stickyRootDirectory = !isProfile && metadata.Owner == 0 &&
                    (metadata.Permissions & UnixFileMode.StickyBit) != 0;
                if (metadata.Type != LinuxDirectory ||
                    (metadata.Owner != _linuxOwner && (isProfile || metadata.Owner != 0)) ||
                    (!stickyRootDirectory && (metadata.Permissions & UntrustedWrite) != 0))
                {
                    throw UnsafeStorage();
                }

                mountId = metadata.MountId;
            }
        }

        foreach (var path in new[] { _applicationDirectory, _root, _quarantineDirectory, _cleanDirectory })
        {
            if (OperatingSystem.IsWindows())
            {
                var directory = new DirectoryInfo(path);
                if (create && ReadWindowsAttributes(path) is null)
                {
                    var security = new DirectorySecurity();
                    SetPrivateWindowsSecurity(security);
                    directory.Create(security);
                }

                ValidateWindowsDirectory(directory, isProfile: false, managed: true);
            }
            else if (OperatingSystem.IsLinux())
            {
                var metadata = ReadLinuxMetadata(path);
                if (create && metadata is null)
                {
                    CreatePrivateLinuxDirectory(path, mountId);
                    metadata = ReadLinuxMetadata(path);
                }

                if (metadata is not { } entry || entry.Owner != _linuxOwner ||
                    entry.MountId != mountId || entry.Type != LinuxDirectory)
                {
                    throw UnsafeStorage();
                }

                // Older installations may have a non-private but non-writable
                // .nexahr parent. Its private CV children still must be 0700.
                var mode = entry.Permissions;
                if (path == _applicationDirectory
                    ? (mode & (SpecialPermissions | UntrustedWrite)) != 0 ||
                        (mode & PrivateDirectoryMode) != PrivateDirectoryMode
                    : mode != PrivateDirectoryMode)
                {
                    throw UnsafeStorage();
                }
            }
        }

        return mountId;
    }

    private bool ValidateFile(string path, ulong mountId, bool allowMissing, bool partialUpload = false)
    {
        if (OperatingSystem.IsWindows())
        {
            var attributes = ReadWindowsAttributes(path);
            if (attributes is null)
                return MissingFile(allowMissing);

            if ((attributes.Value & (FileAttributes.Directory | FileAttributes.ReparsePoint |
                FileAttributes.Device)) != 0)
            {
                throw UnsafeStorage();
            }

            ValidateWindowsFile(path);
        }
        else
        {
            if (ReadLinuxMetadata(path) is not { } metadata)
                return MissingFile(allowMissing);

            // Failed creation may have left a more restrictive umask-adjusted mode.
            var privateMode = partialUpload
                ? (metadata.Permissions & ~PrivateFileMode) == 0
                : metadata.Permissions == PrivateFileMode;
            if (metadata.Type != LinuxRegularFile || !privateMode || metadata.Owner != _linuxOwner ||
                metadata.LinkCount != 1 || metadata.MountId != mountId)
            {
                throw UnsafeStorage();
            }
        }

        return true;
    }

    private static bool MissingFile(bool allowMissing)
    {
        if (!allowMissing)
            throw new FileNotFoundException("CV file is unavailable.");

        return false;
    }

    [SupportedOSPlatform("windows")]
    private static SecurityIdentifier GetWindowsOwner()
    {
        using var identity = WindowsIdentity.GetCurrent();
        return identity.User ?? throw UnsafeStorage();
    }

    [SupportedOSPlatform("windows")]
    private void SetPrivateWindowsSecurity(FileSystemSecurity security)
    {
        security.SetOwner(_windowsOwner!);
        security.SetAccessRuleProtection(isProtected: true, preserveInheritance: false);
        security.AddAccessRule(new FileSystemAccessRule(_windowsOwner!, FileSystemRights.FullControl,
            AccessControlType.Allow));
    }

    [SupportedOSPlatform("windows")]
    private void ValidateWindowsDirectory(DirectoryInfo directory, bool isProfile, bool managed)
    {
        var attributes = ReadWindowsAttributes(directory.FullName);
        if (attributes is null ||
            (attributes.Value & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != FileAttributes.Directory)
        {
            throw UnsafeStorage();
        }

        ValidateWindowsSecurity(directory.GetAccessControl(AccessControlSections.Owner |
            AccessControlSections.Access), managed, isProfile);
    }

    [SupportedOSPlatform("windows")]
    private void ValidateWindowsFile(string path)
    {
        const uint readAccess = (uint)(FileSystemRights.Read | FileSystemRights.Synchronize);
        const uint openExisting = 3;
        const uint openReparsePoint = 0x00200000;
        using var handle = OpenWindowsFile(path, readAccess,
            FileShare.ReadWrite | FileShare.Delete, IntPtr.Zero, openExisting, openReparsePoint, IntPtr.Zero);
        if (handle.IsInvalid || !GetWindowsFileInformation(handle, out var information) ||
            information.LinkCount != 1 ||
            (information.Attributes & (FileAttributes.ReparsePoint | FileAttributes.Directory |
                FileAttributes.Device)) != 0)
        {
            throw UnsafeStorage();
        }

        using var stream = new FileStream(handle, FileAccess.Read);
        ValidateWindowsSecurity(stream.GetAccessControl(), managed: true, isProfile: false);
    }

    [SupportedOSPlatform("windows")]
    private void ValidateWindowsSecurity(FileSystemSecurity security, bool managed, bool isProfile)
    {
        var descriptor = new RawSecurityDescriptor(security.GetSecurityDescriptorBinaryForm(), 0);
        var dacl = descriptor.DiscretionaryAcl ?? throw UnsafeStorage();
        if (managed)
        {
            if (descriptor.Owner != _windowsOwner || !security.AreAccessRulesProtected ||
                dacl.Count != 1 || dacl[0] is not CommonAce rule ||
                rule.AceQualifier != AceQualifier.AccessAllowed || rule.AceFlags != AceFlags.None ||
                rule.IsCallback || rule.SecurityIdentifier != _windowsOwner ||
                rule.AccessMask != (int)FileSystemRights.FullControl)
            {
                throw UnsafeStorage();
            }

            return;
        }

        var owner = descriptor.Owner ?? throw UnsafeStorage();
        if (isProfile ? owner != _windowsOwner : !IsTrustedWindowsSid(owner))
            throw UnsafeStorage();

        // On ancestors, creating unrelated children is fine. Replacing an
        // existing child, modifying attributes/ACLs, or adding entries at the
        // profile anchor itself must be restricted to trusted identities.
        const int genericWriteOrAll = 0x50000000;
        var unsafeRights = genericWriteOrAll | (int)(FileSystemRights.Delete |
            FileSystemRights.DeleteSubdirectoriesAndFiles | FileSystemRights.ChangePermissions |
            FileSystemRights.TakeOwnership | FileSystemRights.WriteAttributes |
            FileSystemRights.WriteExtendedAttributes);
        if (isProfile)
            unsafeRights |= (int)(FileSystemRights.CreateFiles | FileSystemRights.CreateDirectories);

        foreach (GenericAce ace in dacl)
        {
            if ((ace.AceFlags & AceFlags.InheritOnly) != 0)
                continue;

            if (ace is not QualifiedAce access ||
                (access.AceQualifier == AceQualifier.AccessAllowed &&
                    (access.AccessMask & unsafeRights) != 0 && !IsTrustedWindowsSid(access.SecurityIdentifier)))
            {
                throw UnsafeStorage();
            }
        }
    }

    [SupportedOSPlatform("windows")]
    private bool IsTrustedWindowsSid(SecurityIdentifier sid) =>
        sid == _windowsOwner || sid.IsWellKnown(WellKnownSidType.LocalSystemSid) ||
        sid.IsWellKnown(WellKnownSidType.BuiltinAdministratorsSid);

    private static FileAttributes? ReadWindowsAttributes(string path)
    {
        try
        {
            return File.GetAttributes(path);
        }
        catch (FileNotFoundException)
        {
            return null;
        }
    }

    private static IOException UnsafeStorage() =>
        new("Private CV storage permissions or filesystem layout could not be verified.");

    [SupportedOSPlatform("linux")]
    private void CreatePrivateLinuxDirectory(string path, ulong mountId)
    {
        // Only a successfully created staging directory is normalized. Publishing
        // it atomically keeps other constructors from observing its umask mode.
        var staging = Path.Combine(Path.GetDirectoryName(path)!, $".cv-init-{Guid.NewGuid():N}");
        if (LinuxMakeDirectory(staging, (uint)PrivateDirectoryMode) != 0)
            throw LinuxIoFailure("create a private CV directory", Marshal.GetLastPInvokeError());

        var published = false;
        try
        {
            var expected = ReadLinuxMetadata(staging) ?? throw UnsafeStorage();
            if (expected.Type != LinuxDirectory || expected.Owner != _linuxOwner ||
                expected.MountId != mountId || (expected.Permissions & ~PrivateDirectoryMode) != 0)
            {
                throw UnsafeStorage();
            }

            if (expected.Permissions != PrivateDirectoryMode)
                NormalizeLinuxDirectoryMode(staging, expected);

            published = TryRenameLinuxNoReplace(staging, path);
        }
        finally
        {
            // rmdir only removes an empty directory and never follows a leaf symlink.
            if (!published && LinuxRemoveDirectory(staging) != 0 &&
                Marshal.GetLastPInvokeError() != LinuxMissingEntry)
            {
                ReportCleanupFailure("A temporary private CV directory could not be cleaned up.");
            }
        }
    }

    [SupportedOSPlatform("linux")]
    private static void NormalizeLinuxDirectoryMode(string staging, LinuxMetadata expected)
    {
        const int pathOnly = 0x200000;
        const int closeOnExec = 0x80000;
        var fd = LinuxOpen(staging, pathOnly | closeOnExec);
        if (fd < 0)
            throw LinuxIoFailure("open a new private CV directory", Marshal.GetLastPInvokeError());

        using var handle = new SafeFileHandle((IntPtr)fd, ownsHandle: true);
        const int emptyPath = 0x1000;
        var opened = ReadLinuxMetadata("", fd, emptyPath) ?? throw UnsafeStorage();
        if (opened.Type != LinuxDirectory || opened.Owner != expected.Owner ||
            opened.Inode != expected.Inode || opened.MountId != expected.MountId)
        {
            throw UnsafeStorage();
        }

        // O_PATH can open a directory with mode 000. chmod through procfs
        // applies to the pinned inode even if the staging name is replaced.
        var descriptorPath = $"/proc/self/fd/{fd}";
        try
        {
            File.SetUnixFileMode(descriptorPath, PrivateDirectoryMode);
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            throw new IOException("Private CV storage could not set the new directory mode. Ensure /proc/self/fd is available to the service account.");
        }
        var normalized = ReadLinuxMetadata("", fd, emptyPath) ?? throw UnsafeStorage();
        if (normalized.Permissions != PrivateDirectoryMode)
            throw UnsafeStorage();
    }

    private static bool TryRenameLinuxNoReplace(string source, string destination)
    {
        const uint noReplace = 1;
        try
        {
            if (LinuxRename(LinuxCurrentDirectory, source, LinuxCurrentDirectory, destination, noReplace) == 0)
                return true;
        }
        catch (EntryPointNotFoundException)
        {
            throw LinuxCapabilityUnavailable("renameat2(RENAME_NOREPLACE)");
        }
        catch (DllNotFoundException)
        {
            throw LinuxCapabilityUnavailable("renameat2(RENAME_NOREPLACE)");
        }

        var error = Marshal.GetLastPInvokeError();
        if (error == LinuxAlreadyExists)
            return false;
        if (error is LinuxNotImplemented or LinuxInvalidArgument or LinuxOperationNotSupported)
            throw LinuxCapabilityUnavailable("renameat2(RENAME_NOREPLACE)");

        throw LinuxIoFailure("atomically move a private CV entry", error);
    }

    private static LinuxMetadata? ReadLinuxMetadata(string path, int directory = LinuxCurrentDirectory,
        int flags = 0x100) // AT_SYMLINK_NOFOLLOW
    {
        LinuxMetadata metadata;
        try
        {
            if (LinuxStat(directory, path, flags, LinuxMetadataFields, out metadata) != 0)
            {
                var error = Marshal.GetLastPInvokeError();
                if (error == LinuxMissingEntry)
                    return null;
                if (error is LinuxNotImplemented or LinuxInvalidArgument or LinuxOperationNotSupported)
                    throw LinuxCapabilityUnavailable("statx with STATX_MNT_ID");

                throw LinuxIoFailure("verify private CV metadata", error);
            }
        }
        catch (EntryPointNotFoundException)
        {
            throw LinuxCapabilityUnavailable("statx with STATX_MNT_ID");
        }
        catch (DllNotFoundException)
        {
            throw LinuxCapabilityUnavailable("statx with STATX_MNT_ID");
        }

        RequireLinuxMetadataFields(metadata.Mask);
        return metadata;
    }

    internal static void RequireLinuxMetadataFields(uint fields)
    {
        if ((fields & LinuxMetadataFields) != LinuxMetadataFields)
            throw LinuxCapabilityUnavailable("statx with STATX_MNT_ID");
    }

    private static IOException LinuxCapabilityUnavailable(string capability) =>
        new($"Private CV storage requires {capability}. Use Linux 5.8 or later with a compatible libc " +
            "(glibc 2.28 or later where applicable), filesystem and service syscall policy.");

    private static IOException LinuxIoFailure(string operation, int error) =>
        new($"Could not {operation} (Linux errno {error}).");

    // statx has a fixed Linux ABI across supported architectures.
    [StructLayout(LayoutKind.Explicit, Size = 256)]
    private struct LinuxMetadata
    {
        [FieldOffset(0)] public uint Mask;
        [FieldOffset(16)] public uint LinkCount;
        [FieldOffset(20)] public uint Owner;
        [FieldOffset(28)] public ushort Mode;
        [FieldOffset(32)] public ulong Inode;
        [FieldOffset(144)] public ulong MountId;

        public readonly int Type => Mode & LinuxTypeMask;
        public readonly UnixFileMode Permissions => (UnixFileMode)(Mode & ~LinuxTypeMask);
    }

    [DllImport("libc", EntryPoint = "statx", SetLastError = true)]
    private static extern int LinuxStat(int directory, [MarshalAs(UnmanagedType.LPUTF8Str)] string path,
        int flags, uint mask, out LinuxMetadata metadata);

    [DllImport("libc", EntryPoint = "geteuid")]
    private static extern uint GetEffectiveUserId();

    [DllImport("libc", EntryPoint = "renameat2", SetLastError = true)]
    private static extern int LinuxRename(int sourceDirectory, [MarshalAs(UnmanagedType.LPUTF8Str)] string source,
        int destinationDirectory, [MarshalAs(UnmanagedType.LPUTF8Str)] string destination, uint flags);

    [DllImport("libc", EntryPoint = "mkdir", SetLastError = true)]
    private static extern int LinuxMakeDirectory([MarshalAs(UnmanagedType.LPUTF8Str)] string path, uint mode);

    [DllImport("libc", EntryPoint = "open", SetLastError = true)]
    private static extern int LinuxOpen([MarshalAs(UnmanagedType.LPUTF8Str)] string path, int flags);

    [DllImport("libc", EntryPoint = "rmdir", SetLastError = true)]
    private static extern int LinuxRemoveDirectory([MarshalAs(UnmanagedType.LPUTF8Str)] string path);

    [StructLayout(LayoutKind.Explicit, Size = 52)]
    private struct WindowsFileInformation
    {
        [FieldOffset(0)] public FileAttributes Attributes;
        [FieldOffset(40)] public uint LinkCount;
    }

    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, ExactSpelling = true,
        SetLastError = true)]
    private static extern SafeFileHandle OpenWindowsFile(string path, uint access, FileShare share,
        IntPtr security, uint disposition, uint flags, IntPtr template);

    [DllImport("kernel32.dll", EntryPoint = "GetFileInformationByHandle", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetWindowsFileInformation(SafeFileHandle handle, out WindowsFileInformation information);
}
