using NexaHR.Application.DTOs.Calendar;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Calendar;

internal sealed class CalendarPolicyUpdate
{
    private readonly CalendarRevisionWriter _writer;
    private readonly CalendarAuthorization _authorization;

    public CalendarPolicyUpdate(
        NexaHRDbContext db,
        CalendarAuthorization authorization)
    {
        _writer = new CalendarRevisionWriter(db);
        _authorization = authorization;
    }

    public async Task<
        CalendarServiceResult<CalendarPolicyVersion>>
        PrepareAsync(
            Guid actorUserId,
            UpdateWorkCalendarRequest request,
            CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        var authorization =
            await _authorization.AuthorizeAsync(
                actorUserId,
                new[] { AppRoles.HRManager },
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return Fail(
                authorization.Status,
                authorization.ErrorCode ?? "ACCESS_DENIED",
                authorization.Message ?? "Access denied.");
        }

        if (request is null)
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_REQUEST",
                "A calendar update request is required.");
        }

        var today = CalendarBusinessClock.Today;

        if (!CalendarWriteValidation.IsValidEffectiveDate(
                request.EffectiveFrom, today))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_EFFECTIVE_DATE",
                "The effective date must be in the future.");
        }

        if (!CalendarWriteValidation.TryGetWorkingDaysMask(
                request.WorkingDays,
                out var workingDaysMask))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_WORKING_DAYS",
                "Provide valid and unique working days.");
        }

        if (!CalendarWriteValidation.IsValidAttendancePolicy(
                request.StandardStartTime,
                request.GraceMinutes))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_ATTENDANCE_POLICY",
                "The attendance start time or grace period is invalid.");
        }

        if (!CalendarWriteValidation.TryNormalizeChangeReason(
                request.ChangeReason,
                out var changeReason))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_CHANGE_REASON",
                "A valid change reason is required.");
        }

        if (!CalendarWriteValidation.TryDecodeRowVersion(
                request.RowVersion,
                out var expectedRowVersion))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_ROW_VERSION",
                "A valid calendar concurrency token is required.");
        }

        var prepared =
            await _writer.PrepareRevisionAsync(
                actorUserId,
                request.EffectiveFrom!.Value,
                expectedRowVersion,
                changeReason,
                cancellationToken);

        if (!prepared.IsSuccess)
        {
            return prepared;
        }

        var revision = prepared.Data
            ?? throw new InvalidOperationException(
                "Calendar revision preparation returned no data.");

        if (revision.WorkingDaysMask == workingDaysMask &&
            revision.StandardStartTime ==
                request.StandardStartTime!.Value &&
            revision.GraceMinutes ==
                request.GraceMinutes!.Value)
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "NO_CALENDAR_CHANGES",
                "No calendar policy changes were supplied.");
        }

        revision.WorkingDaysMask = workingDaysMask;
        revision.StandardStartTime =
            request.StandardStartTime!.Value;

        revision.GraceMinutes =
            request.GraceMinutes!.Value;

        // Return the proposed revision without saving it.
        // Pending-request impact evaluation and audit
        // staging must be completed by the caller
        // before the transaction is committed.

        return CalendarServiceResult<
            CalendarPolicyVersion>.Ok(revision);
    }

    private static CalendarServiceResult<
        CalendarPolicyVersion> Fail(
            CalendarResultStatus status,
            string code,
            string message)
    {
        return CalendarServiceResult<
            CalendarPolicyVersion>.Fail(
                status, code, message);
    }
}
