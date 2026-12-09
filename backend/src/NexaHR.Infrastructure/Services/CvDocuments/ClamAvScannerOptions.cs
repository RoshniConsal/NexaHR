namespace NexaHR.Infrastructure.Services.CvDocuments;

public sealed class ClamAvScannerOptions
{
    public const string SectionName = "Recruitment:MalwareScanner";

    public string? ExecutablePath { get; set; }
    public int TimeoutSeconds { get; set; } = 90;

    internal bool HasValidTimeout => TimeoutSeconds is >= 5 and <= 180;

    internal static string? ResolvePath(string? configuredPath, PlatformID? platform, string programFiles)
    {
        if (platform is not (PlatformID.Unix or PlatformID.Win32NT))
            return null;

        if (configuredPath is null)
        {
            return platform == PlatformID.Unix
                ? "/usr/bin/clamscan"
                : IsWindowsDrivePath(programFiles)
                    ? programFiles.TrimEnd('\\', '/') + @"\ClamAV\clamscan.exe"
                    : null;
        }

        if (configuredPath.Length == 0 || configuredPath.Any(char.IsControl) ||
            configuredPath.Contains('"') || configuredPath != configuredPath.Trim())
        {
            return null;
        }

        if (platform == PlatformID.Win32NT)
        {
            return IsWindowsDrivePath(configuredPath) &&
                configuredPath.AsSpan(2).IndexOfAny(":?*<>|") < 0 &&
                configuredPath.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) &&
                !configuredPath[3..].Split('\\', '/').Any(IsWindowsDeviceName)
                ? configuredPath
                : null;
        }

        if (!configuredPath.StartsWith('/') || configuredPath.StartsWith("//", StringComparison.Ordinal))
            return null;

        var normalized = Path.GetFullPath(configuredPath);
        if (normalized is "/dev" or "/proc" or "/sys" ||
            normalized.StartsWith("/dev/", StringComparison.Ordinal) ||
            normalized.StartsWith("/proc/", StringComparison.Ordinal) ||
            normalized.StartsWith("/sys/", StringComparison.Ordinal))
        {
            return null;
        }

        return normalized;
    }

    private static bool IsWindowsDeviceName(string component)
    {
        var stem = component.Split('.', 2)[0].TrimEnd().ToUpperInvariant();
        return stem is "CON" or "PRN" or "AUX" or "NUL" or "CONIN$" or "CONOUT$" ||
            (stem.Length == 4 && (stem.StartsWith("COM", StringComparison.Ordinal) ||
                stem.StartsWith("LPT", StringComparison.Ordinal)) &&
                stem[3] is >= '1' and <= '9' or '¹' or '²' or '³');
    }

    private static bool IsWindowsDrivePath(string path) =>
        path.Length >= 3 && char.IsAsciiLetter(path[0]) && path[1] == ':' && path[2] is '\\' or '/';
}
