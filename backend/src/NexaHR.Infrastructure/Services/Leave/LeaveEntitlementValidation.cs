namespace NexaHR.Infrastructure.Services.Leave;

internal static class LeaveEntitlementValidation
{
    public static bool IsValidYear(int year)
    {
        return year is >= 1 and <= 9999;
    }

    public static bool IsValidIdentity(Guid id)
    {
        return id != Guid.Empty;
    }

    public static bool IsValidOpeningAllowance(
        int? allowance)
    {
        return allowance.HasValue &&
               allowance.Value >= 0;
    }

    public static bool IsValidAdjustment(
        int? daysDelta)
    {
        return daysDelta.HasValue &&
               daysDelta.Value != 0;
    }

    public static bool TryNormalizeReason(
        string? value,
        out string normalized)
    {
        normalized = value?.Trim() ?? string.Empty;

        return normalized.Length is >= 1 and <= 500 &&
               !normalized.Any(char.IsControl);
    }

    public static bool TryDecodeRowVersion(
        string? value,
        out byte[] rowVersion)
    {
        rowVersion = [];

        if (string.IsNullOrWhiteSpace(value) ||
            value.Length > 100)
        {
            return false;
        }

        try
        {
            var decoded = Convert.FromBase64String(value);

            if (decoded.Length != 8 ||
                Convert.ToBase64String(decoded) != value)
            {
                return false;
            }

            rowVersion = decoded;

            return true;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    public static bool MatchesRowVersion(
        byte[] current,
        byte[] supplied)
    {
        return current.Length == 8 &&
               supplied.Length == 8 &&
               current.AsSpan().SequenceEqual(supplied);
    }

    public static bool TryCalculateAdjustedBalance(
        int currentBalance,
        int daysDelta,
        out int resultingBalance)
    {
        resultingBalance = 0;

        if (currentBalance < 0 || daysDelta == 0)
        {
            return false;
        }

        var calculated =
            (long)currentBalance + daysDelta;

        if (calculated < 0 ||
            calculated > int.MaxValue)
        {
            return false;
        }

        resultingBalance = (int)calculated;

        return true;
    }

    public static bool TryGetPaginationOffset(
        int page,
        int pageSize,
        out int offset)
    {
        offset = 0;

        if (page < 1 ||
            pageSize is < 1 or > 100)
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

    public static bool IsValidApprovalContext(
        Guid? approvalRequestId,
        Guid? cancellationRequestId)
    {
        if (approvalRequestId == Guid.Empty ||
            cancellationRequestId == Guid.Empty)
        {
            return false;
        }

        return !(approvalRequestId.HasValue &&
                 cancellationRequestId.HasValue);
    }
}
