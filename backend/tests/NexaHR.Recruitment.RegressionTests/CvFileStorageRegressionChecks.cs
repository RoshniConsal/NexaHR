using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using NexaHR.Infrastructure.Services.CvDocuments;

internal static class CvFileStorageRegressionChecks
{
    private static readonly byte[] Sample = [0, 1, 2, 3, 0xff];

    public static int Run()
    {
        var tests = new (string Name, Action<string>? Run)[]
        {
            ("Initialize and round-trip a private CV", IsSupported() ? RoundTrip : null),
            ("Reject promotion collision and preserve both files", IsSupported() ? Collision : null),
            ("Reject invalid and traversal storage keys", IsSupported() ? InvalidKeys : null),
            ("Accept the size limit and clean up rejected uploads", IsSupported() ? UploadLimits : null),
            ("Clean up canceled and failed streams", IsSupported() ? FailedStreams : null),
            ("Preserve the upload error when cleanup is unsafe", IsSupported() ? UploadAndCleanupFailure : null),
            ("Concurrent storage initialization publishes private directories", IsSupported() ? ConcurrentInitialization : null),
            ("Reject hard-linked CV files and preserve the external file", IsSupported() ? RejectHardLinks : null),
            ("Atomic promotion races with another promotion or destination creator", IsSupported() ? ConcurrentPromotion : null),
            ("Linux: private modes under a restrictive child-process umask", OperatingSystem.IsLinux() ? RestrictiveUmask : null),
            ("Linux: fail closed when native metadata lacks mount ID", OperatingSystem.IsLinux() ? MissingLinuxMountId : null),
            ("Reject an existing directory in place of a CV", IsSupported() ? UnexpectedEntry : null),
            ("Linux: preserve private modes and compatible existing storage", OperatingSystem.IsLinux() ? LinuxModes : null),
            ("Linux: reject non-private directories and files", OperatingSystem.IsLinux() ? LinuxUnsafeModes : null),
            ("Linux: reject ancestor, managed-directory and file symlinks", OperatingSystem.IsLinux() ? RejectLinks : null),
            ("Windows NTFS: verify owner and protected DACLs through promotion", OperatingSystem.IsWindows() ? WindowsPermissions : null),
            ("Windows NTFS: reject a broadened file or directory DACL", OperatingSystem.IsWindows() ? WindowsUnsafeAcl : null),
            ("Windows NTFS: reject directory and file symlinks", OperatingSystem.IsWindows() ? WindowsLinks : null),
            ("Windows NTFS: reject directory junctions", OperatingSystem.IsWindows() ? WindowsJunctions : null),
        };

        var passed = 0;
        var failed = 0;
        var skipped = 0;
        foreach (var (name, run) in tests)
        {
            if (run is null)
            {
                skipped++;
                Console.WriteLine($"SKIP CV storage: {name} (requires the named platform)");
                continue;
            }

            try
            {
                using (var profile = new TemporaryProfile())
                    run(profile.Path);

                passed++;
                Console.WriteLine($"PASS CV storage: {name}");
            }
            catch (WindowsLinkPrivilegeRequired)
            {
                skipped++;
                Console.WriteLine($"SKIP CV storage: {name} (runner lacks Windows symlink capability)");
            }
            catch (Exception error)
            {
                failed++;
                Console.Error.WriteLine($"FAIL CV storage: {name}: {error}");
            }
        }

        Console.WriteLine($"CV storage: {passed} passed, {failed} failed, {skipped} skipped.");
        Console.WriteLine("PENDING CV storage: mount-boundary and cross-account access and ownership checks require separately provisioned fixtures.");
        return failed;
    }

    private static bool IsSupported() => OperatingSystem.IsLinux() || OperatingSystem.IsWindows();

    private static void RoundTrip(string profile)
    {
        var storage = new CvFileStorage(profile);
        var stored = Save(storage, Sample);
        var quarantine = storage.GetQuarantinePath(stored.StorageKey);
        var clean = CleanPath(profile, stored.StorageKey);

        Require(Path.GetDirectoryName(quarantine) == QuarantinePath(profile), "Unexpected quarantine path.");
        Require(File.ReadAllBytes(quarantine).SequenceEqual(Sample), "Quarantine bytes differ.");
        Require(stored.SizeBytes == Sample.Length, "Stored length differs.");
        Require(stored.Sha256Hash == Convert.ToHexString(SHA256.HashData(Sample)), "Stored hash differs.");
        Require(!File.Exists(clean), "Unpromoted file appears in clean storage.");
        Throws<FileNotFoundException>(() => storage.OpenCleanRead(stored.StorageKey).Dispose());

        storage.PromoteToClean(stored.StorageKey);
        using (var source = storage.OpenCleanRead(stored.StorageKey))
        using (var copy = new MemoryStream())
        {
            source.CopyTo(copy);
            Require(copy.ToArray().SequenceEqual(Sample), "Clean bytes differ.");
        }

        Require(!File.Exists(quarantine) && File.Exists(clean), "Promotion did not move the file.");
        storage.Delete(stored.StorageKey);
        storage.Delete(stored.StorageKey);
        Require(!File.Exists(clean), "Delete left a clean file.");
    }

    private static void Collision(string profile)
    {
        var storage = new CvFileStorage(profile);
        var stored = Save(storage, Sample);
        var quarantine = storage.GetQuarantinePath(stored.StorageKey);
        var clean = CleanPath(profile, stored.StorageKey);
        storage.PromoteToClean(stored.StorageKey);

        byte[] distinct = [9, 8, 7];
        var other = Save(storage, distinct);
        File.Move(storage.GetQuarantinePath(other.StorageKey), quarantine);

        Throws<IOException>(() => storage.PromoteToClean(stored.StorageKey));
        Require(File.ReadAllBytes(clean).SequenceEqual(Sample), "Collision overwrote the destination.");
        Require(File.ReadAllBytes(quarantine).SequenceEqual(distinct), "Collision modified the source.");
        storage.Delete(stored.StorageKey);
        Require(!File.Exists(clean) && !File.Exists(quarantine), "Delete did not clear both locations.");
    }

    private static void InvalidKeys(string profile)
    {
        var storage = new CvFileStorage(profile);
        var valid = Guid.NewGuid().ToString("N").ToUpperInvariant();
        Require(Path.GetFileName(storage.GetQuarantinePath(valid)) == valid, "Valid uppercase key changed.");
        foreach (var key in new[] { "", new string('0', 32), "../outside", @"..\outside",
            Path.Combine(profile, "outside"), $"{valid}:stream", $" {valid}", $"{valid}/", Guid.NewGuid().ToString() })
        {
            Throws<ArgumentException>(() => storage.GetQuarantinePath(key));
            Throws<ArgumentException>(() => storage.PromoteToClean(key));
            Throws<ArgumentException>(() => storage.OpenCleanRead(key).Dispose());
            Throws<ArgumentException>(() => storage.Delete(key));
        }
    }

    private static void UploadLimits(string profile)
    {
        const int limit = 5 * 1024 * 1024;
        var storage = new CvFileStorage(profile);
        var file = Save(storage, new byte[limit]);
        Require(file.SizeBytes == limit, "Exact upload limit was rejected or truncated.");
        storage.Delete(file.StorageKey);

        Throws<InvalidDataException>(() => Save(storage, []));
        Throws<InvalidDataException>(() => Save(storage, new byte[limit + 1]));
        Require(!Directory.EnumerateFileSystemEntries(QuarantinePath(profile)).Any(), "Rejected upload left a file.");
    }

    private static void FailedStreams(string profile)
    {
        var storage = new CvFileStorage(profile);
        using var cancellation = new CancellationTokenSource();
        using var canceled = new InterruptedStream(cancellation);
        using var failed = new InterruptedStream(null);
        Throws<OperationCanceledException>(() =>
            storage.SaveToQuarantineAsync(canceled, cancellation.Token).GetAwaiter().GetResult());
        Throws<IOException>(() => storage.SaveToQuarantineAsync(failed).GetAwaiter().GetResult());
        Require(!Directory.EnumerateFileSystemEntries(QuarantinePath(profile)).Any(), "Interrupted write left a file.");
    }

    private static void UploadAndCleanupFailure(string profile)
    {
        var storage = new CvFileStorage(profile);
        var clean = CleanPath(profile, "");
        var savedClean = clean + "-saved";
        var original = new IOException("Synthetic read failure before unsafe cleanup.");
        using var stream = new InterruptedStream(null, () =>
        {
            Directory.Move(clean, savedClean);
            File.WriteAllBytes(clean, Sample);
            throw original;
        });

        var failure = Throws<IOException>(() => storage.SaveToQuarantineAsync(stream).GetAwaiter().GetResult());
        Require(ReferenceEquals(failure, original), "Cleanup replaced the original upload error.");
        Require(failure.Data[CvFileStorage.UploadCleanupFailureKey] is true, "Cleanup failure was not recorded.");
        Require(File.ReadAllBytes(clean).SequenceEqual(Sample), "Unsafe path was modified during cleanup.");
        var upload = Directory.GetFiles(QuarantinePath(profile)).Single();
        Require(File.ReadAllBytes(upload).SequenceEqual(Sample), "Rejected cleanup modified the partial upload.");

        File.Delete(clean);
        Directory.Move(savedClean, clean);
        storage.Delete(Path.GetFileName(upload));
    }

    private static void ConcurrentInitialization(string profile)
    {
        Parallel.For(0, 12, _ => new CvFileStorage(profile));
        var storage = new CvFileStorage(profile);
        var file = Save(storage, Sample);
        storage.Delete(file.StorageKey);
        Require(!Directory.EnumerateFileSystemEntries(profile, ".cv-init-*", SearchOption.AllDirectories).Any(),
            "Concurrent initialization left staging entries.");
    }

    private static void ConcurrentPromotion(string profile)
    {
        var storage = new CvFileStorage(profile);
        var shared = Save(storage, Sample);
        var (first, second) = Race(
            () => TryPromote(storage, shared.StorageKey),
            () => TryPromote(storage, shared.StorageKey));
        Require(first != second, "Exactly one promotion of the same source must succeed.");
        Require(File.ReadAllBytes(CleanPath(profile, shared.StorageKey)).SequenceEqual(Sample), "Racing promotion changed bytes.");
        storage.Delete(shared.StorageKey);

        byte[] competitorBytes = [17, 23, 42];
        for (var iteration = 0; iteration < 48; iteration++)
        {
            var file = Save(storage, Sample);
            var competitor = Save(storage, competitorBytes);
            var source = storage.GetQuarantinePath(file.StorageKey);
            var competitorPath = storage.GetQuarantinePath(competitor.StorageKey);
            var destination = CleanPath(profile, file.StorageKey);

            var (promoted, linked) = Race(
                () => TryPromote(storage, file.StorageKey),
                () => TryCreateHardLink(competitorPath, destination));
            Require(promoted != linked, "Promotion and exclusive destination creation both won or both failed.");
            Require(File.ReadAllBytes(destination).SequenceEqual(promoted ? Sample : competitorBytes),
                "A competing destination was overwritten.");
            Require(File.Exists(source) == linked, "The losing promotion did not preserve its source.");
            if (linked)
                File.Delete(competitorPath); // Release the test-created hard link before storage cleanup.

            storage.Delete(file.StorageKey);
            storage.Delete(competitor.StorageKey);
        }
    }

    private static bool TryPromote(CvFileStorage storage, string key)
    {
        try
        {
            storage.PromoteToClean(key);
            return true;
        }
        catch (IOException)
        {
            return false;
        }
    }

    private static (bool First, bool Second) Race(Func<bool> first, Func<bool> second)
    {
        using var start = new Barrier(2);
        bool Run(Func<bool> operation)
        {
            if (!start.SignalAndWait(TimeSpan.FromSeconds(10)))
                throw new TimeoutException("Concurrent test workers did not reach the starting barrier.");

            return operation();
        }

        var firstTask = Task.Run(() => Run(first));
        var secondTask = Task.Run(() => Run(second));
        Task.WaitAll(firstTask, secondTask);
        return (firstTask.Result, secondTask.Result);
    }

    private static void RestrictiveUmask(string profile)
    {
        var host = Environment.ProcessPath ?? throw new InvalidOperationException("Test host path is unavailable.");
        var start = new ProcessStartInfo(host) { UseShellExecute = false };
        if (string.Equals(Path.GetFileNameWithoutExtension(host), "dotnet", StringComparison.Ordinal))
            start.ArgumentList.Add(typeof(CvFileStorageRegressionChecks).Assembly.Location);

        start.ArgumentList.Add("--cv-storage-restrictive-umask");
        start.Environment["TMPDIR"] = profile;
        using var child = Process.Start(start) ?? throw new InvalidOperationException("Could not launch the umask check.");
        if (!child.WaitForExit(30000))
        {
            child.Kill(entireProcessTree: true);
            child.WaitForExit();
            throw new TimeoutException("Restrictive umask check timed out.");
        }

        Require(child.ExitCode == 0, $"Restrictive umask child exited with code {child.ExitCode}.");
    }

    internal static int RunRestrictiveUmaskChild()
    {
        if (!OperatingSystem.IsLinux())
            return 1;

        using var profile = new TemporaryProfile();
        var mode = SetProcessUmask(0x1ff); // 0777, limited to this isolated child process.
        try
        {
            var storage = new CvFileStorage(profile.Path);
            const UnixFileMode stdFileMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
            foreach (var directory in new[] { Path.Combine(profile.Path, ".nexahr"), RootPath(profile.Path),
                QuarantinePath(profile.Path), CleanPath(profile.Path, "") })
            {
                Require(File.GetUnixFileMode(directory) == (stdFileMode | UnixFileMode.UserExecute),
                    "Directory mode was not normalized to 0700.");
            }

            var file = Save(storage, Sample);
            Require(File.GetUnixFileMode(storage.GetQuarantinePath(file.StorageKey)) == stdFileMode,
                "File mode was not normalized to 0600.");
            storage.PromoteToClean(file.StorageKey);
            storage.Delete(file.StorageKey);
            Require(!Directory.EnumerateFileSystemEntries(profile.Path, ".cv-init-*", SearchOption.AllDirectories).Any(),
                "Restrictive umask check left staging entries.");
            return 0;
        }
        finally
        {
            SetProcessUmask(mode);
        }
    }

    private static void MissingLinuxMountId(string profile)
    {
        const uint basicMetadata = 0x010f;
        var failure = Throws<IOException>(() => CvFileStorage.RequireLinuxMetadataFields(basicMetadata));
        Require(failure.Message.Contains("STATX_MNT_ID", StringComparison.Ordinal) &&
            failure.Message.Contains("Linux 5.8", StringComparison.Ordinal), "Unsupported metadata error lacks guidance.");
        CvFileStorage.RequireLinuxMetadataFields(basicMetadata | 0x1000);
    }

    private static void RejectHardLinks(string profile)
    {
        using var external = new TemporaryProfile();
        var storage = new CvFileStorage(profile);
        var stored = Save(storage, Sample);
        var sentinel = Path.Combine(external.Path, stored.StorageKey);
        File.Move(storage.GetQuarantinePath(stored.StorageKey), sentinel);
        var destination = CleanPath(profile, stored.StorageKey);
        Require(TryCreateHardLink(sentinel, destination), "Hard-link fixture already exists.");

        Throws<IOException>(() => storage.OpenCleanRead(stored.StorageKey).Dispose());
        Throws<IOException>(() => storage.Delete(stored.StorageKey));
        Require(File.ReadAllBytes(destination).SequenceEqual(Sample) && File.ReadAllBytes(sentinel).SequenceEqual(Sample),
            "Rejected hard link or external sentinel was modified.");
        File.Delete(destination);
    }

    private static bool TryCreateHardLink(string source, string destination)
    {
        if (OperatingSystem.IsWindows())
        {
            if (CreateWindowsHardLink(destination, source, IntPtr.Zero))
                return true;

            var windowsError = Marshal.GetLastPInvokeError();
            if (windowsError is 80 or 183) // ERROR_FILE_EXISTS or ERROR_ALREADY_EXISTS
                return false;

            throw new IOException($"Could not create an NTFS hard-link fixture (Windows error {windowsError}).");
        }

        if (CreateLinuxHardLink(source, destination) == 0)
            return true;

        var error = Marshal.GetLastPInvokeError();
        if (error == 17) // EEXIST
            return false;

        throw new IOException($"Could not create a Linux hard-link fixture (errno {error}).");
    }

    private static void UnexpectedEntry(string profile)
    {
        var storage = new CvFileStorage(profile);
        var key = Guid.NewGuid().ToString("N");
        var path = CleanPath(profile, key);
        Directory.CreateDirectory(path);
        Throws<IOException>(() => storage.OpenCleanRead(key).Dispose());
        Throws<IOException>(() => storage.Delete(key));
        Require(Directory.Exists(path), "Unexpected entry was removed.");
    }

    [SupportedOSPlatform("linux")]
    private static void LinuxModes(string profile)
    {
        const UnixFileMode privateDirectory = UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute;
        const UnixFileMode privateFile = UnixFileMode.UserRead | UnixFileMode.UserWrite;
        var application = Path.Combine(profile, ".nexahr");
        var legacyParentMode = privateDirectory | UnixFileMode.GroupRead | UnixFileMode.GroupExecute |
            UnixFileMode.OtherRead | UnixFileMode.OtherExecute;
        Directory.CreateDirectory(application, legacyParentMode);
        File.SetUnixFileMode(application, legacyParentMode);
        var storage = new CvFileStorage(profile);
        Require(File.GetUnixFileMode(application) == legacyParentMode, "Legacy parent mode changed.");
        foreach (var path in new[] { RootPath(profile), QuarantinePath(profile), CleanPath(profile, "") })
            Require(File.GetUnixFileMode(path) == privateDirectory, "Private directory mode differs.");

        var file = Save(storage, Sample);
        Require(File.GetUnixFileMode(storage.GetQuarantinePath(file.StorageKey)) == privateFile, "Quarantine mode differs.");
        storage.PromoteToClean(file.StorageKey);
        Require(File.GetUnixFileMode(CleanPath(profile, file.StorageKey)) == privateFile, "Promoted mode differs.");
        using var reopened = new CvFileStorage(profile).OpenCleanRead(file.StorageKey);
        Require(reopened.Length == Sample.Length, "Existing private file was rejected.");
    }

    [SupportedOSPlatform("linux")]
    private static void LinuxUnsafeModes(string profile)
    {
        var storage = new CvFileStorage(profile);
        var file = Save(storage, Sample);
        var path = storage.GetQuarantinePath(file.StorageKey);
        File.SetUnixFileMode(path, File.GetUnixFileMode(path) | UnixFileMode.OtherRead);
        Throws<IOException>(() => storage.GetQuarantinePath(file.StorageKey));
        Throws<IOException>(() => storage.Delete(file.StorageKey));
        Require(File.ReadAllBytes(path).SequenceEqual(Sample), "Unsafe file was modified.");

        var root = RootPath(profile);
        var unsafeMode = File.GetUnixFileMode(root) | UnixFileMode.GroupWrite;
        File.SetUnixFileMode(root, unsafeMode);
        Throws<IOException>(() => new CvFileStorage(profile));
        Require(File.GetUnixFileMode(root) == unsafeMode, "Unsafe directory was silently changed.");
    }

    private static void RejectLinks(string profile)
    {
        using var external = new TemporaryProfile();
        const UnixFileMode externalMode = UnixFileMode.UserRead | UnixFileMode.UserWrite |
            UnixFileMode.UserExecute | UnixFileMode.GroupRead | UnixFileMode.GroupExecute;
        if (OperatingSystem.IsLinux())
            File.SetUnixFileMode(external.Path, externalMode);

        var sentinel = Path.Combine(external.Path, "sentinel");
        File.WriteAllBytes(sentinel, Sample);
        var application = Path.Combine(profile, ".nexahr");
        Directory.CreateSymbolicLink(application, external.Path);
        Throws<IOException>(() => new CvFileStorage(profile));
        Require(!Directory.Exists(Path.Combine(external.Path, "private-cv")), "Link target acquired a CV tree.");
        Directory.Delete(application);

        var profileLink = Path.Combine(external.Path, "profile-link");
        Directory.CreateSymbolicLink(profileLink, profile);
        Throws<IOException>(() => new CvFileStorage(profileLink));
        Directory.Delete(profileLink);

        var storage = new CvFileStorage(profile);
        var key = Guid.NewGuid().ToString("N");
        var quarantine = Path.Combine(QuarantinePath(profile), key);
        var clean = CleanPath(profile, key);
        File.CreateSymbolicLink(quarantine, sentinel);
        File.CreateSymbolicLink(clean, sentinel);
        Throws<IOException>(() => storage.GetQuarantinePath(key));
        Throws<IOException>(() => storage.PromoteToClean(key));
        Throws<IOException>(() => storage.OpenCleanRead(key).Dispose());
        Throws<IOException>(() => storage.Delete(key));
        File.Delete(quarantine);
        File.Delete(clean);

        RejectRedirectedDirectories(profile, external.Path, storage, key,
            (link, target) => Directory.CreateSymbolicLink(link, target));

        Require(File.ReadAllBytes(sentinel).SequenceEqual(Sample), "Link target was modified.");
        if (OperatingSystem.IsLinux())
            Require(File.GetUnixFileMode(external.Path) == externalMode, "Link target permissions changed.");
    }

    private static void RejectRedirectedDirectories(string profile, string external, CvFileStorage storage,
        string key, Action<string, string> createLink)
    {
        foreach (var directory in new[] { QuarantinePath(profile), CleanPath(profile, ""), RootPath(profile),
            Path.Combine(profile, ".nexahr") })
        {
            // The target has the layout and a genuinely private matching-key file
            // that an operation would reach if it accepted the redirected branch.
            var targetProfile = Directory.CreateDirectory(Path.Combine(external, $"nexahr-target-{Guid.NewGuid():N}")).FullName;
            var targetStorage = new CvFileStorage(targetProfile);
            var targetFile = Save(targetStorage, Sample);
            var targetQuarantine = Path.Combine(QuarantinePath(targetProfile), key);
            File.Move(targetStorage.GetQuarantinePath(targetFile.StorageKey), targetQuarantine);
            targetStorage.PromoteToClean(key);
            var targetClean = CleanPath(targetProfile, key);
            var other = Save(targetStorage, Sample);
            File.Move(targetStorage.GetQuarantinePath(other.StorageKey), targetQuarantine);
            var target = Path.Combine(targetProfile, Path.GetRelativePath(profile, directory));
            var saved = directory + "-saved";
            Directory.Move(directory, saved);

            try
            {
                createLink(directory, target);
                Throws<IOException>(() => storage.OpenCleanRead(key).Dispose());
                Throws<IOException>(() => storage.Delete(key));
                Throws<IOException>(() => new CvFileStorage(profile));
                Require(File.ReadAllBytes(targetQuarantine).SequenceEqual(Sample) &&
                    File.ReadAllBytes(targetClean).SequenceEqual(Sample), "Matching-key sentinels were changed.");
                using var verified = targetStorage.OpenCleanRead(key);
                Require(verified.Length == Sample.Length, "The target file's security policy changed.");
                Require(targetStorage.GetQuarantinePath(key) == targetQuarantine, "Target quarantine security changed.");
            }
            finally
            {
                if (Directory.Exists(directory) && new DirectoryInfo(directory).LinkTarget is not null)
                    Directory.Delete(directory);

                Directory.Move(saved, directory);
            }
        }
    }

    [SupportedOSPlatform("windows")]
    private static void WindowsPermissions(string profile)
    {
        using var identity = WindowsIdentity.GetCurrent();
        var storage = new CvFileStorage(profile);
        foreach (var path in new[] { Path.Combine(profile, ".nexahr"), RootPath(profile), QuarantinePath(profile), CleanPath(profile, "") })
            RequirePrivateAcl(new DirectoryInfo(path).GetAccessControl(), identity.User!);

        var file = Save(storage, Sample);
        RequirePrivateAcl(new FileInfo(storage.GetQuarantinePath(file.StorageKey)).GetAccessControl(), identity.User!);
        storage.PromoteToClean(file.StorageKey);
        RequirePrivateAcl(new FileInfo(CleanPath(profile, file.StorageKey)).GetAccessControl(), identity.User!);
    }

    [SupportedOSPlatform("windows")]
    private static void RequirePrivateAcl(FileSystemSecurity security, SecurityIdentifier owner)
    {
        Require(security.GetOwner(typeof(SecurityIdentifier)) == owner, "Unexpected Windows owner.");
        Require(security.AreAccessRulesProtected, "Windows DACL permits inheritance.");
        var rules = security.GetAccessRules(true, true, typeof(SecurityIdentifier));
        Require(rules.Count == 1 && rules[0] is FileSystemAccessRule rule &&
            rule.IdentityReference == owner && rule.AccessControlType == AccessControlType.Allow &&
            !rule.IsInherited && rule.FileSystemRights == FileSystemRights.FullControl,
            "Unexpected Windows access rules.");
    }

    [SupportedOSPlatform("windows")]
    private static void WindowsUnsafeAcl(string profile)
    {
        var storage = new CvFileStorage(profile);
        var file = Save(storage, Sample);
        var info = new FileInfo(storage.GetQuarantinePath(file.StorageKey));
        var fileSecurity = info.GetAccessControl();
        var broadRule = new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.WorldSid, null),
            FileSystemRights.Read, AccessControlType.Allow);
        fileSecurity.AddAccessRule(broadRule);
        info.SetAccessControl(fileSecurity);
        Throws<IOException>(() => storage.GetQuarantinePath(file.StorageKey));
        Throws<IOException>(() => storage.Delete(file.StorageKey));
        Require(info.Exists, "Rejected file was removed.");

        var directory = new DirectoryInfo(RootPath(profile));
        var directorySecurity = directory.GetAccessControl();
        directorySecurity.SetAccessRuleProtection(false, false);
        directory.SetAccessControl(directorySecurity);
        Throws<IOException>(() => new CvFileStorage(profile));
    }

    private static void WindowsLinks(string profile)
    {
        try
        {
            RejectLinks(profile);
        }
        catch (IOException error) when (error.HResult == unchecked((int)0x80070522))
        {
            // ERROR_PRIVILEGE_NOT_HELD
            throw new WindowsLinkPrivilegeRequired();
        }
    }

    [SupportedOSPlatform("windows")]
    private static void WindowsJunctions(string profile)
    {
        using var external = new TemporaryProfile();
        var storage = new CvFileStorage(profile);
        RejectRedirectedDirectories(profile, external.Path, storage, Guid.NewGuid().ToString("N"),
            CreateWindowsJunction);
    }

    private static void CreateWindowsJunction(string link, string target)
    {
        var start = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,
            "WindowsPowerShell", "v1.0", "powershell.exe")) { UseShellExecute = false };
        foreach (var argument in new[] { "-NoProfile", "-NonInteractive", "-Command",
            "$ErrorActionPreference = 'Stop'; New-Item -ItemType Junction -Path $env:NEXAHR_TEST_JUNCTION -Target $env:NEXAHR_TEST_TARGET | Out-Null" })
        {
            start.ArgumentList.Add(argument);
        }

        start.Environment["NEXAHR_TEST_JUNCTION"] = link;
        start.Environment["NEXAHR_TEST_TARGET"] = target;
        using var child = Process.Start(start) ?? throw new InvalidOperationException("Could not launch the junction fixture command.");
        if (!child.WaitForExit(30000))
        {
            child.Kill(entireProcessTree: true);
            child.WaitForExit();
            throw new TimeoutException("Junction fixture creation timed out.");
        }

        Require(child.ExitCode == 0 && (File.GetAttributes(link) & FileAttributes.ReparsePoint) != 0,
            "Could not create the junction fixture.");
    }

    [DllImport("libc", EntryPoint = "umask")]
    private static extern uint SetProcessUmask(uint mask);

    [DllImport("libc", EntryPoint = "link", SetLastError = true)]
    private static extern int CreateLinuxHardLink([MarshalAs(UnmanagedType.LPUTF8Str)] string source,
        [MarshalAs(UnmanagedType.LPUTF8Str)] string destination);

    [DllImport("kernel32.dll", EntryPoint = "CreateHardLinkW", CharSet = CharSet.Unicode, ExactSpelling = true,
        SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CreateWindowsHardLink(string link, string source, IntPtr security);

    private sealed class WindowsLinkPrivilegeRequired : Exception;

    private static string RootPath(string profile) => Path.Combine(profile, ".nexahr", "private-cv");
    private static string QuarantinePath(string profile) => Path.Combine(RootPath(profile), "quarantine");
    private static string CleanPath(string profile, string key) => Path.Combine(RootPath(profile), "clean", key);

    private static NexaHR.Application.Interfaces.CvDocuments.CvStoredFile Save(CvFileStorage storage, byte[] bytes)
    {
        using var stream = new MemoryStream(bytes);
        return storage.SaveToQuarantineAsync(stream).GetAwaiter().GetResult();
    }

    private static void Require(bool condition, string message)
    {
        if (!condition)
            throw new InvalidOperationException(message);
    }

    private static T Throws<T>(Action action) where T : Exception
    {
        try
        {
            action();
        }
        catch (T error)
        {
            return error;
        }

        throw new InvalidOperationException($"Expected {typeof(T).Name}.");
    }

    private sealed class TemporaryProfile : IDisposable
    {
        public string Path { get; } = Directory.CreateTempSubdirectory("nexahr-cv-").FullName;

        public void Dispose() => Directory.Delete(Path, recursive: true);
    }

    private sealed class InterruptedStream(CancellationTokenSource? cancellation, Action? beforeFailure = null) : MemoryStream(Sample)
    {
        private bool _started;

        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
        {
            if (!_started)
            {
                _started = true;
                return base.ReadAsync(buffer, cancellationToken);
            }

            beforeFailure?.Invoke();
            cancellation?.Cancel();
            cancellationToken.ThrowIfCancellationRequested();
            throw new IOException("Synthetic stream failure.");
        }
    }
}
