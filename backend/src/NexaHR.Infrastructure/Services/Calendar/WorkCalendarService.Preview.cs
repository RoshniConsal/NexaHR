using NexaHR.Application.DTOs.Calendar;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Calendar;

public sealed partial class WorkCalendarService
{
    // API-030: Preview proposed calendar and holiday changes.
    public async Task<
        CalendarServiceResult<CalendarImpactPreviewResponse>>
        PreviewImpactAsync(
            Guid actorUserId,
            CalendarImpactPreviewRequest request,
            CancellationToken cancellationToken = default)
    {
        var authorization =
            await _authorization.AuthorizeAsync(
                actorUserId,
                [AppRoles.HRManager],
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return PreviewFailure(
                authorization.Status,
                authorization.ErrorCode!,
                authorization.Message!);
        }

        if (request is null)
        {
            return PreviewFailure(
                CalendarResultStatus.ValidationError,
                "INVALID_REQUEST",
                "A preview request is required.");
        }

        var executor =
            new CalendarTransactionExecutor(_db);

        return await executor
            .ExecuteAsync<CalendarImpactPreviewResponse>(
                async ct =>
                {
                    var today =
                        CalendarBusinessClock.Today;

                    if (!CalendarWriteValidation
                        .IsValidEffectiveDate(
                            request.EffectiveFrom, today))
                    {
                        return PreviewFailure(
                            CalendarResultStatus.ValidationError,
                            "INVALID_EFFECTIVE_DATE",
                            "The effective date must be in the future.");
                    }

                    var latest =
                        await _resolver.GetLatestAsync(ct);

                    if (latest is null)
                    {
                        return PreviewFailure(
                            CalendarResultStatus.Conflict,
                            "CALENDAR_NOT_INITIALIZED",
                            "The company calendar is not initialized.");
                    }

                    var writer =
                        new CalendarRevisionWriter(_db);

                    var prepared =
                        await writer.PrepareRevisionAsync(
                            actorUserId,
                            request.EffectiveFrom!.Value,
                            latest.RowVersion,
                            "Impact preview only",
                            ct);

                    if (!prepared.IsSuccess)
                    {
                        return PreviewFailure(
                            prepared.Status,
                            prepared.ErrorCode!,
                            prepared.Message!);
                    }

                    var revision = prepared.Data
                        ?? throw new InvalidOperationException(
                            "Preview revision missing.");

                    if (request.WorkingDays is not null)
                    {
                        if (!CalendarWriteValidation
                            .TryGetWorkingDaysMask(
                                request.WorkingDays,
                                out var mask))
                        {
                            return PreviewFailure(
                                CalendarResultStatus.ValidationError,
                                "INVALID_WORKING_DAYS",
                                "Provide valid and unique working days.");
                        }

                        revision.WorkingDaysMask = mask;
                    }

                    var start =
                        request.StandardStartTime ??
                        revision.StandardStartTime;

                    var grace =
                        request.GraceMinutes ??
                        revision.GraceMinutes;

                    if (!CalendarWriteValidation
                        .IsValidAttendancePolicy(start, grace))
                    {
                        return PreviewFailure(
                            CalendarResultStatus.ValidationError,
                            "INVALID_ATTENDANCE_POLICY",
                            "The attendance policy is invalid.");
                    }

                    revision.StandardStartTime = start;
                    revision.GraceMinutes = grace;

                    var processedHolidayIds =
                        new HashSet<Guid>();

                    foreach (var change in
                        request.HolidayChanges ?? [])
                    {
                        ct.ThrowIfCancellationRequested();

                        if (change is null)
                        {
                            return PreviewFailure(
                                CalendarResultStatus.ValidationError,
                                "INVALID_HOLIDAY_CHANGE",
                                "A holiday change is required.");
                        }

                        var operation =
                            change.Operation?
                                .Trim()
                                .ToLowerInvariant();

                        CalendarServiceResult<CalendarHoliday>
                            result;

                        switch (operation)
                        {
                            case "create":
                                if (change.HolidayId.HasValue)
                                {
                                    return PreviewFailure(
                                        CalendarResultStatus.ValidationError,
                                        "UNEXPECTED_HOLIDAY_ID",
                                        "A new holiday cannot specify an existing ID.");
                                }

                                result =
                                    HolidayRevisionPreparation.Create(
                                        revision,
                                        change.HolidayDate,
                                        change.Name,
                                        today);

                                break;

                            case "update":
                            case "delete":
                                if (!change.HolidayId.HasValue ||
                                    change.HolidayId.Value ==
                                        Guid.Empty)
                                {
                                    return PreviewFailure(
                                        CalendarResultStatus.ValidationError,
                                        "HOLIDAY_ID_REQUIRED",
                                        "A valid holiday ID is required.");
                                }

                                var holidayId =
                                    change.HolidayId.Value;

                                if (!processedHolidayIds.Add(
                                        holidayId))
                                {
                                    return PreviewFailure(
                                        CalendarResultStatus.ValidationError,
                                        "DUPLICATE_HOLIDAY_CHANGE",
                                        "A holiday may be changed only once per preview.");
                                }

                                if (operation == "update")
                                {
                                    result =
                                        HolidayRevisionPreparation.Update(
                                            revision,
                                            holidayId,
                                            change.HolidayDate,
                                            change.Name,
                                            today);
                                }
                                else
                                {
                                    if (change.HolidayDate.HasValue ||
                                        change.Name is not null)
                                    {
                                        return PreviewFailure(
                                            CalendarResultStatus.ValidationError,
                                            "INVALID_HOLIDAY_DELETE",
                                            "Delete requires only the holiday ID.");
                                    }

                                    result =
                                        HolidayRevisionPreparation.Delete(
                                            revision,
                                            holidayId,
                                            today);
                                }

                                break;

                            default:
                                return PreviewFailure(
                                    CalendarResultStatus.ValidationError,
                                    "INVALID_HOLIDAY_OPERATION",
                                    "Use create, update or delete.");
                        }

                        if (!result.IsSuccess)
                        {
                            return PreviewFailure(
                                result.Status,
                                result.ErrorCode!,
                                result.Message!);
                        }
                    }

                    var impactService =
                        new CalendarPendingRequestImpact(_db);

                    var impact =
                        await impactService.EvaluateAsync(
                            revision,
                            actorUserId,
                            stageRevalidation: false,
                            cancellationToken: ct);

                    if (_db.ChangeTracker.HasChanges())
                    {
                        throw new InvalidOperationException(
                            "Impact preview must not stage database changes.");
                    }

                    return CalendarServiceResult<
                        CalendarImpactPreviewResponse>
                            .Ok(impact);
                },
                cancellationToken);
    }

    private static CalendarServiceResult<
        CalendarImpactPreviewResponse> PreviewFailure(
            CalendarResultStatus status,
            string code,
            string message)
    {
        return CalendarServiceResult<
            CalendarImpactPreviewResponse>.Fail(
                status, code, message);
    }
}
