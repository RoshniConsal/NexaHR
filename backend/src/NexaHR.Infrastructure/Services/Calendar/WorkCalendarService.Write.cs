using NexaHR.Application.DTOs.Calendar;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.Interfaces.Calendar;

namespace NexaHR.Infrastructure.Services.Calendar;

public sealed partial class WorkCalendarService
{
    private readonly IAuditWriter? _calendarAuditWriter;

    public async Task<
        CalendarServiceResult<CalendarChangeResponse>>
        UpdateCalendarAsync(
            Guid actorUserId,
            UpdateWorkCalendarRequest request,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        var auditWriter = _calendarAuditWriter
            ?? throw new InvalidOperationException(
                "Calendar audit writer is not configured.");

        var executor =
            new CalendarTransactionExecutor(_db);

        var preparation =
            new CalendarPolicyUpdate(
                _db, _authorization);

        var impactService =
            new CalendarPendingRequestImpact(_db);

        var persistence =
            new CalendarRevisionPersistence(_db);

        var audit =
            new CalendarAuditEvents(auditWriter);

        return await executor
            .ExecuteAsync<CalendarChangeResponse>(
                async ct =>
                {
                    var prepared =
                        await preparation.PrepareAsync(
                            actorUserId,
                            request,
                            ct);

                    if (!prepared.IsSuccess)
                    {
                        return CalendarServiceResult<
                            CalendarChangeResponse>.Fail(
                                prepared.Status,
                                prepared.ErrorCode!,
                                prepared.Message!);
                    }

                    var revision = prepared.Data
                        ?? throw new InvalidOperationException(
                            "Prepared calendar revision missing.");

                    var impact =
                        await impactService.EvaluateAsync(
                            revision,
                            actorUserId,
                            stageRevalidation: true,
                            cancellationToken: ct);

                    return await persistence.PersistAsync(
                        revision,
                        impact,
                        () =>
                        {
                            audit.StageCalendarUpdated(
                                actorUserId,
                                revision);
                        },
                        cancellationToken: ct);
                },
                cancellationToken);
    }
}
