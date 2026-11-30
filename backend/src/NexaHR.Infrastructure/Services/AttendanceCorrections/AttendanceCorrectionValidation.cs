using NexaHR.Application.DTOs.AttendanceCorrections;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Services.Attendance;

namespace NexaHR.Infrastructure.Services.AttendanceCorrections;

internal sealed record ValidatedCorrectionProposal(
    DateOnly BusinessDate,
    Guid? AttendanceId,
    byte[]? OriginalAttendanceRowVersion,
    DateTime ClockInAtUtc,
    DateTime? ClockOutAtUtc,
    string Location,
    string Reason);

internal sealed record ValidatedCorrectionDecision(
    string Decision,
    string? Comment,
    byte[] RowVersion,
    string? IdempotencyKey);

internal static class AttendanceCorrectionValidation
{
    public const string OwnScope = "Own";
    public const string InboxScope = "Inbox";

    public static bool TryValidateProposal(
        CreateAttendanceCorrectionRequest? request,
        DateOnly joiningDate,
        DateTimeOffset now,
        out ValidatedCorrectionProposal? proposal,
        out string errorCode,
        out string message)
    {
        proposal = null;
        errorCode = string.Empty;
        message = string.Empty;

        if (request is null ||
            !request.BusinessDate.HasValue ||
            !request.ProposedClockInAt.HasValue)
        {
            errorCode = "CORRECTION_REQUIRED_FIELDS";
            message =
                "Business date and proposed clock-in are required.";
            return false;
        }

        var businessDate = request.BusinessDate.Value;

        var today =
            AttendanceCalendarContext.GetBusinessDate(now);

        if (businessDate > today)
        {
            errorCode = "CORRECTION_FUTURE_DATE";
            message =
                "Future attendance corrections are not allowed.";
            return false;
        }

        if (businessDate < joiningDate)
        {
            errorCode = "CORRECTION_BEFORE_JOINING_DATE";
            message =
                "Attendance cannot precede the joining date.";
            return false;
        }

        var clockIn = request.ProposedClockInAt.Value;
        var clockOut = request.ProposedClockOutAt;

        if (clockIn > now ||
            (clockOut.HasValue && clockOut.Value > now))
        {
            errorCode = "CORRECTION_FUTURE_TIME";
            message =
                "Proposed attendance times cannot be in the future.";
            return false;
        }

        if (AttendanceCalendarContext.GetBusinessDate(clockIn)
                != businessDate ||
            (clockOut.HasValue &&
             AttendanceCalendarContext.GetBusinessDate(
                 clockOut.Value) != businessDate))
        {
            errorCode = "CORRECTION_BUSINESS_DATE_MISMATCH";
            message =
                "Proposed times must belong to the same business date.";
            return false;
        }

        if (clockOut.HasValue &&
            clockOut.Value <= clockIn)
        {
            errorCode = "CORRECTION_INVALID_CLOCK_ORDER";
            message =
                "Clock-out must be later than clock-in.";
            return false;
        }

        if (!AttendanceValidation.TryNormalizeLocation(
                request.Location,
                out var location))
        {
            errorCode = "CORRECTION_INVALID_LOCATION";
            message =
                "Location must be Office, Remote or Hybrid.";
            return false;
        }

        var reason = request.Reason?.Trim();

        if (string.IsNullOrWhiteSpace(reason) ||
            reason.Length > 1000)
        {
            errorCode = "CORRECTION_INVALID_REASON";
            message =
                "A reason of up to 1000 characters is required.";
            return false;
        }

        byte[]? originalVersion = null;

        if (request.AttendanceId.HasValue)
        {
            if (request.AttendanceId.Value == Guid.Empty)
            {
                errorCode = "CORRECTION_INVALID_ATTENDANCE_ID";
                message = "Attendance ID is invalid.";
                return false;
            }

            if (!AttendanceValidation.TryDecodeRowVersion(
                    request.OriginalAttendanceRowVersion,
                    out var decodedVersion))
            {
                errorCode = "CORRECTION_INVALID_ORIGINAL_VERSION";
                message =
                    "A valid original attendance version is required.";
                return false;
            }

            originalVersion = decodedVersion;
        }
        else if (request.OriginalAttendanceRowVersion is not null)
        {
            errorCode = "CORRECTION_UNEXPECTED_ORIGINAL_VERSION";
            message =
                "A missing attendance record cannot have an original version.";
            return false;
        }

        proposal = new ValidatedCorrectionProposal(
            businessDate,
            request.AttendanceId,
            originalVersion,
            clockIn.UtcDateTime,
            clockOut?.UtcDateTime,
            location,
            reason);

        return true;
    }

    public static bool TryValidateDecision(
        AttendanceCorrectionDecisionRequest? request,
        out ValidatedCorrectionDecision? decision,
        out string errorCode,
        out string message)
    {
        decision = null;
        errorCode = string.Empty;
        message = string.Empty;

        if (request is null)
        {
            errorCode = "CORRECTION_DECISION_REQUIRED";
            message = "A correction decision is required.";
            return false;
        }

        var normalizedDecision = request.Decision?.Trim();

        if (string.Equals(
                normalizedDecision,
                AttendanceCorrectionStatuses.Approved,
                StringComparison.OrdinalIgnoreCase))
        {
            normalizedDecision =
                AttendanceCorrectionStatuses.Approved;
        }
        else if (string.Equals(
                     normalizedDecision,
                     AttendanceCorrectionStatuses.Rejected,
                     StringComparison.OrdinalIgnoreCase))
        {
            normalizedDecision =
                AttendanceCorrectionStatuses.Rejected;
        }
        else
        {
            errorCode = "CORRECTION_INVALID_DECISION";
            message = "Decision must be Approved or Rejected.";
            return false;
        }

        var comment = request.Comment?.Trim();

        if (string.IsNullOrWhiteSpace(comment))
        {
            comment = null;
        }

        if (comment?.Length > 1000)
        {
            errorCode = "CORRECTION_COMMENT_TOO_LONG";
            message =
                "Decision comment cannot exceed 1000 characters.";
            return false;
        }

        if (normalizedDecision ==
                AttendanceCorrectionStatuses.Rejected &&
            comment is null)
        {
            errorCode = "CORRECTION_REJECTION_COMMENT_REQUIRED";
            message = "Rejection requires a comment.";
            return false;
        }

        if (!AttendanceValidation.TryDecodeRowVersion(
                request.RowVersion,
                out var rowVersion))
        {
            errorCode = "CORRECTION_INVALID_ROW_VERSION";
            message = "A valid correction version is required.";
            return false;
        }

        var idempotencyKey = request.IdempotencyKey?.Trim();

        if (request.IdempotencyKey is not null &&
            (string.IsNullOrWhiteSpace(idempotencyKey) ||
             idempotencyKey.Length > 128))
        {
            errorCode = "CORRECTION_INVALID_IDEMPOTENCY_KEY";
            message =
                "Idempotency key must contain 1 to 128 characters.";
            return false;
        }

        decision = new ValidatedCorrectionDecision(
            normalizedDecision,
            comment,
            rowVersion,
            idempotencyKey);

        return true;
    }

    public static bool TryNormalizeScope(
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

    public static bool TryNormalizeStatus(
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
            AttendanceCorrectionStatuses.Pending,
            AttendanceCorrectionStatuses.Approved,
            AttendanceCorrectionStatuses.Rejected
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

    public static bool IsValidDateRange(
        DateOnly? fromDate,
        DateOnly? toDate,
        DateOnly today)
    {
        return AttendanceValidation.IsValidDateRange(
            fromDate,
            toDate,
            today);
    }

    public static bool TryGetPaginationOffset(
        int page,
        int pageSize,
        out int offset)
    {
        return AttendanceValidation.TryGetPaginationOffset(
            page,
            pageSize,
            out offset);
    }
}
