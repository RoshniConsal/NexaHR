using NexaHR.Application.DTOs.Calendar;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Calendar;

public sealed partial class HolidayService
{
    private readonly IAuditWriter _calendarAuditWriter;

    // API-032
    public Task<CalendarServiceResult<CalendarChangeResponse>>
        CreateHolidayAsync(
            Guid actorUserId,
            CreateHolidayRequest request,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        return ExecuteHolidayChangeAsync(
            actorUserId,
            request.EffectiveFrom,
            request.ChangeReason,
            request.RowVersion,
            "create",
            (revision, today) =>
                HolidayRevisionPreparation.Create(
                    revision,
                    request.HolidayDate,
                    request.Name,
                    today),
            cancellationToken);
    }

    // API-033
    public Task<CalendarServiceResult<CalendarChangeResponse>>
        UpdateHolidayAsync(
            Guid actorUserId,
            Guid holidayId,
            UpdateHolidayRequest request,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        return ExecuteHolidayChangeAsync(
            actorUserId,
            request.EffectiveFrom,
            request.ChangeReason,
            request.RowVersion,
            "update",
            (revision, today) =>
                HolidayRevisionPreparation.Update(
                    revision,
                    holidayId,
                    request.HolidayDate,
                    request.Name,
                    today),
            cancellationToken);
    }

    // API-034
    public Task<CalendarServiceResult<CalendarChangeResponse>>
        DeleteHolidayAsync(
            Guid actorUserId,
            Guid holidayId,
            DeleteHolidayRequest request,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        return ExecuteHolidayChangeAsync(
            actorUserId,
            request.EffectiveFrom,
            request.ChangeReason,
            request.RowVersion,
            "delete",
            (revision, today) =>
                HolidayRevisionPreparation.Delete(
                    revision,
                    holidayId,
                    today),
            cancellationToken);
    }

    private async Task<
        CalendarServiceResult<CalendarChangeResponse>>
        ExecuteHolidayChangeAsync(
            Guid actorUserId,
            DateOnly? effectiveFrom,
            string? changeReason,
            string? rowVersion,
            string operation,
            Func<
                CalendarPolicyVersion,
                DateOnly,
                CalendarServiceResult<CalendarHoliday>>
                prepareHoliday,
            CancellationToken cancellationToken)
    {
        var authorization =
            await _authorization.AuthorizeAsync(
                actorUserId,
                [AppRoles.HRManager],
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return HolidayFailure(
                authorization.Status,
                authorization.ErrorCode!,
                authorization.Message!);
        }

        var executor =
            new CalendarTransactionExecutor(_db);

        return await executor
            .ExecuteAsync<CalendarChangeResponse>(
                async ct =>
                {
                    var today =
                        CalendarBusinessClock.Today;

                    if (!CalendarWriteValidation
                        .IsValidEffectiveDate(
                            effectiveFrom, today))
                    {
                        return HolidayFailure(
                            CalendarResultStatus.ValidationError,
                            "INVALID_EFFECTIVE_DATE",
                            "The effective date must be in the future.");
                    }

                    if (!CalendarWriteValidation
                        .TryNormalizeChangeReason(
                            changeReason,
                            out var reason))
                    {
                        return HolidayFailure(
                            CalendarResultStatus.ValidationError,
                            "INVALID_CHANGE_REASON",
                            "A valid change reason is required.");
                    }

                    if (!CalendarWriteValidation
                        .TryDecodeRowVersion(
                            rowVersion,
                            out var expectedVersion))
                    {
                        return HolidayFailure(
                            CalendarResultStatus.ValidationError,
                            "INVALID_ROW_VERSION",
                            "A valid concurrency token is required.");
                    }

                    var writer =
                        new CalendarRevisionWriter(_db);

                    var prepared =
                        await writer.PrepareRevisionAsync(
                            actorUserId,
                            effectiveFrom!.Value,
                            expectedVersion,
                            reason,
                            ct);

                    if (!prepared.IsSuccess)
                    {
                        return HolidayFailure(
                            prepared.Status,
                            prepared.ErrorCode!,
                            prepared.Message!);
                    }

                    var revision = prepared.Data
                        ?? throw new InvalidOperationException(
                            "Prepared calendar revision missing.");

                    var changed =
                        prepareHoliday(revision, today);

                    if (!changed.IsSuccess)
                    {
                        return HolidayFailure(
                            changed.Status,
                            changed.ErrorCode!,
                            changed.Message!);
                    }

                    var holiday = changed.Data
                        ?? throw new InvalidOperationException(
                            "Prepared holiday missing.");

                    var impactService =
                        new CalendarPendingRequestImpact(_db);

                    var impact =
                        await impactService.EvaluateAsync(
                            revision,
                            actorUserId,
                            stageRevalidation: true,
                            cancellationToken: ct);

                    var persistence =
                        new CalendarRevisionPersistence(_db);

                    var audit =
                        new CalendarAuditEvents(
                            _calendarAuditWriter);

                    var holidayResponse =
                        operation == "delete"
                            ? null
                            : CalendarResponseMapper.ToHoliday(
                                holiday, revision);

                    return await persistence.PersistAsync(
                        revision,
                        impact,
                        () =>
                        {
                            switch (operation)
                            {
                                case "create":
                                    audit.StageHolidayCreated(
                                        actorUserId,
                                        holiday.HolidayId);
                                    break;

                                case "update":
                                    audit.StageHolidayUpdated(
                                        actorUserId,
                                        holiday.HolidayId);
                                    break;

                                case "delete":
                                    audit.StageHolidayDeleted(
                                        actorUserId,
                                        holiday.HolidayId);
                                    break;

                                default:
                                    throw new InvalidOperationException(
                                        "Unknown holiday operation.");
                            }
                        },
                        holidayResponse,
                        ct);
                },
                cancellationToken);
    }

    private static CalendarServiceResult<
        CalendarChangeResponse> HolidayFailure(
            CalendarResultStatus status,
            string code,
            string message)
    {
        return CalendarServiceResult<
            CalendarChangeResponse>.Fail(
                status, code, message);
    }
}
