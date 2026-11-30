using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

internal sealed record ValidatedLeaveDates(
    Guid LeaveTypeId,
    DateOnly StartDate,
    DateOnly EndDate,
    int LeaveYear);

internal sealed record ValidatedLeaveDecision(
    string Decision,
    string? Comment,
    byte[] RowVersion,
    string? IdempotencyKey);

internal static class LeaveManagementValidation
{
    internal const string OwnScope = "Own";

    internal const string InboxScope = "Inbox";

    internal static bool TryValidateDates(
        Guid? leaveTypeId,
        DateOnly? startDate,
        DateOnly? endDate,
        DateOnly joiningDate,
        DateOnly today,
        out ValidatedLeaveDates? result,
        out string errorCode,
        out string message)
    {
        result = null;
        errorCode = string.Empty;
        message = string.Empty;

        if (!leaveTypeId.HasValue ||
            leaveTypeId.Value == Guid.Empty)
        {
            errorCode = "LEAVE_INVALID_TYPE";
            message = "A valid leave type is required.";
            return false;
        }

        if (!startDate.HasValue ||
            !endDate.HasValue)
        {
            errorCode = "LEAVE_DATES_REQUIRED";
            message = "Start and end dates are required.";
            return false;
        }

        var start = startDate.Value;
        var end = endDate.Value;

        if (end < start)
        {
            errorCode = "LEAVE_INVALID_DATE_RANGE";
            message = "End date cannot precede start date.";
            return false;
        }

        if (start.Year != end.Year)
        {
            errorCode = "LEAVE_CROSS_YEAR_NOT_ALLOWED";
            message = "Leave must fall within one calendar year.";
            return false;
        }

        if (start < joiningDate)
        {
            errorCode = "LEAVE_BEFORE_JOINING_DATE";
            message = "Leave cannot precede the joining date.";
            return false;
        }

        if (start < today)
        {
            errorCode = "LEAVE_PAST_DATE_NOT_ALLOWED";
            message = "Leave cannot start in the past.";
            return false;
        }

        result = new ValidatedLeaveDates(
            leaveTypeId.Value,
            start,
            end,
            start.Year);

        return true;
    }

    internal static bool TryNormalizeReason(
        string? value,
        bool required,
        out string? reason)
    {
        reason = null;

        if (value is null)
        {
            return !required;
        }

        if (value.Length > 1000)
        {
            return false;
        }

        var normalized = value.Trim();

        if (normalized.Length == 0)
        {
            return !required;
        }

        reason = normalized;

        return true;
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

        var buffer = new byte[8];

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

        rowVersion = buffer;

        return true;
    }

    internal static bool MatchesRowVersion(
        byte[]? current,
        byte[]? expected)
    {
        return current is { Length: 8 } &&
               expected is { Length: 8 } &&
               current.AsSpan().SequenceEqual(expected);
    }

    internal static bool TryNormalizeIdempotencyKey(
        string? value,
        out string? key)
    {
        key = null;

        if (value is null)
        {
            return true;
        }

        if (value.Length > 128)
        {
            return false;
        }

        var normalized = value.Trim();

        if (normalized.Length == 0 ||
            normalized.Any(char.IsControl))
        {
            return false;
        }

        key = normalized;

        return true;
    }

    internal static bool TryValidateDecision(
        string? decision,
        string? comment,
        string? rowVersion,
        string? idempotencyKey,
        out ValidatedLeaveDecision? result,
        out string errorCode,
        out string message)
    {
        result = null;
        errorCode = string.Empty;
        message = string.Empty;

        string normalizedDecision;

        if (string.Equals(
                decision?.Trim(),
                LeaveStatuses.Approved,
                StringComparison.OrdinalIgnoreCase))
        {
            normalizedDecision = LeaveStatuses.Approved;
        }
        else if (string.Equals(
                     decision?.Trim(),
                     LeaveStatuses.Rejected,
                     StringComparison.OrdinalIgnoreCase))
        {
            normalizedDecision = LeaveStatuses.Rejected;
        }
        else
        {
            errorCode = "LEAVE_INVALID_DECISION";
            message = "Decision must be Approved or Rejected.";
            return false;
        }

        var requiresComment =
            normalizedDecision == LeaveStatuses.Rejected;

        if (!TryNormalizeReason(
                comment,
                requiresComment,
                out var normalizedComment))
        {
            errorCode = "LEAVE_INVALID_DECISION_COMMENT";
            message = requiresComment
                ? "Rejection requires a valid comment."
                : "Comment cannot exceed 1000 characters.";

            return false;
        }

        if (!TryDecodeRowVersion(
                rowVersion,
                out var decodedVersion))
        {
            errorCode = "LEAVE_INVALID_ROW_VERSION";
            message = "A valid row version is required.";
            return false;
        }

        if (string.IsNullOrWhiteSpace(idempotencyKey))
        {
            errorCode = "LEAVE_IDEMPOTENCY_KEY_REQUIRED";
            message = "An idempotency key is required.";
            return false;
        }

        if (!TryNormalizeIdempotencyKey(
                idempotencyKey,
                out var normalizedKey) ||
            normalizedKey is null)
        {
            errorCode = "LEAVE_INVALID_IDEMPOTENCY_KEY";
            message = "The idempotency key is invalid.";
            return false;
        }

        result = new ValidatedLeaveDecision(
            normalizedDecision,
            normalizedComment,
            decodedVersion,
            normalizedKey);

        return true;
    }

    internal static bool TryNormalizeScope(
        string? value,
        string defaultScope,
        out string scope)
    {
        scope = string.Empty;

        var candidate = value is null
            ? defaultScope
            : value.Trim();

        if (string.Equals(
                candidate,
                OwnScope,
                StringComparison.OrdinalIgnoreCase))
        {
            scope = OwnScope;
            return true;
        }

        if (string.Equals(
                candidate,
                InboxScope,
                StringComparison.OrdinalIgnoreCase))
        {
            scope = InboxScope;
            return true;
        }

        return false;
    }

    internal static bool TryNormalizeStatus(
        string? value,
        out string? status)
    {
        status = null;

        if (value is null)
        {
            return true;
        }

        var candidate = value.Trim();

        foreach (var allowed in new[]
        {
            LeaveStatuses.Pending,
            LeaveStatuses.Approved,
            LeaveStatuses.Rejected,
            LeaveStatuses.Cancelled
        })
        {
            if (string.Equals(
                    candidate,
                    allowed,
                    StringComparison.OrdinalIgnoreCase))
            {
                status = allowed;
                return true;
            }
        }

        return false;
    }

    internal static bool IsValidQueryDateRange(
        DateOnly? fromDate,
        DateOnly? toDate)
    {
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

        var calculatedOffset =
            ((long)page - 1) * pageSize;

        if (calculatedOffset > int.MaxValue)
        {
            return false;
        }

        offset = (int)calculatedOffset;

        return true;
    }

    internal static bool CanRequestCancellation(
        string status,
        DateOnly startDate,
        DateOnly today)
    {
        return status == LeaveStatuses.Approved &&
               startDate > today;
    }

    internal static bool CanWithdrawPending(
        string status)
    {
        return status == LeaveStatuses.Pending;
    }
}
