namespace NexaHR.Infrastructure.Services.Leave;

internal static class LeaveTypeValidation
{
    internal static bool TryNormalizeName(
        string? value,
        out string name,
        out string normalizedName)
    {
        name = value?.Trim() ?? string.Empty;
        normalizedName = string.Empty;

        if (name.Length is < 1 or > 150)
        {
            return false;
        }

        if (name.Any(char.IsControl))
        {
            return false;
        }

        normalizedName = name.ToUpperInvariant();

        return normalizedName.Length <= 150;
    }

    internal static bool TryNormalizeDescription(
        string? value,
        out string? description)
    {
        description = string.IsNullOrWhiteSpace(value)
            ? null
            : value.Trim();

        return description is null ||
               description.Length <= 500;
    }

    internal static bool TryNormalizeChangeReason(
        string? value,
        out string reason)
    {
        reason = value?.Trim() ?? string.Empty;

        return reason.Length is >= 1 and <= 500;
    }

    internal static bool TryDecodeRowVersion(
        string? value,
        out byte[] rowVersion)
    {
        rowVersion = Array.Empty<byte>();

        if (value is null || value.Length != 12)
        {
            return false;
        }

        Span<byte> buffer = stackalloc byte[8];

        if (!Convert.TryFromBase64String(
                value,
                buffer,
                out var written) ||
            written != 8)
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
        byte[] actual,
        byte[] expected)
    {
        return actual.Length == 8 &&
               expected.Length == 8 &&
               actual.AsSpan().SequenceEqual(expected);
    }

    internal static bool IsValidDescriptionUpdate(
        string? description,
        bool clearDescription)
    {
        return !clearDescription ||
               description is null;
    }
}
