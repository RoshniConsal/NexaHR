namespace NexaHR.Infrastructure.Services.Attendance;

internal static class AttendanceValidation
{
    internal static bool IsValidIdentity(Guid id)
    {
        return id != Guid.Empty;
    }

    internal static bool TryNormalizeLocation(
        string? value,
        out string location)
    {
        location = string.Empty;

        if (string.IsNullOrWhiteSpace(value))
        {
            return false;
        }

        var normalized = value.Trim();

        if (normalized.Length > 200 ||
            normalized.Any(char.IsControl))
        {
            return false;
        }

        // ATT-01: Only supported work locations are accepted.
        if (string.Equals(
                normalized,
                "Office",
                StringComparison.OrdinalIgnoreCase))
        {
            location = "Office";
            return true;
        }

        if (string.Equals(
                normalized,
                "Remote",
                StringComparison.OrdinalIgnoreCase))
        {
            location = "Remote";
            return true;
        }

        if (string.Equals(
                normalized,
                "Hybrid",
                StringComparison.OrdinalIgnoreCase))
        {
            location = "Hybrid";
            return true;
        }

        return false;
    }

    internal static bool TryDecodeRowVersion(
        string? value,
        out byte[] rowVersion)
    {
        rowVersion = Array.Empty<byte>();

        if (string.IsNullOrWhiteSpace(value) ||
            value.Length != 12)
        {
            return false;
        }

        Span<byte> buffer = stackalloc byte[8];

        if (!Convert.TryFromBase64String(
                value,
                buffer,
                out var bytesWritten) ||
            bytesWritten != 8)
        {
            return false;
        }

        if (!string.Equals(
                Convert.ToBase64String(buffer),
                value,
                StringComparison.Ordinal))
        {
            return false;
        }

        rowVersion = buffer.ToArray();

        return true;
    }

    internal static bool MatchesRowVersion(
        byte[]? current,
        byte[]? supplied)
    {
        return current is { Length: 8 } &&
               supplied is { Length: 8 } &&
               current.AsSpan().SequenceEqual(supplied);
    }

    internal static bool IsValidDateRange(
        DateOnly? fromDate,
        DateOnly? toDate,
        DateOnly today)
    {
        if (fromDate.HasValue &&
            fromDate.Value > today)
        {
            return false;
        }

        if (toDate.HasValue &&
            toDate.Value > today)
        {
            return false;
        }

        return !fromDate.HasValue ||
               !toDate.HasValue ||
               fromDate.Value <= toDate.Value;
    }

    internal static bool TryGetPaginationOffset(
        int page,
        int pageSize,
        out int offset)
    {
        offset = 0;

        if (page < 1 ||
            pageSize < 1 ||
            pageSize > 100)
        {
            return false;
        }

        var calculated =
            ((long)page - 1) * pageSize;

        if (calculated > int.MaxValue)
        {
            return false;
        }

        offset = (int)calculated;

        return true;
    }

    internal static bool IsValidClockOut(
        DateTime clockInAtUtc,
        DateTime clockOutAtUtc)
    {
        return clockOutAtUtc > clockInAtUtc;
    }
}
