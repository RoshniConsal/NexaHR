using NexaHR.Application.DTOs.Calendar;

namespace NexaHR.Application.Interfaces.Calendar;

public interface IWorkCalendarService
{
    // API-027
    Task<CalendarServiceResult<WorkCalendarResponse>>
        GetEffectiveCalendarAsync(
            Guid actorUserId,
            DateOnly? businessDate,
            CancellationToken cancellationToken = default);

    // API-028
    Task<CalendarServiceResult<CalendarChangeResponse>>
        UpdateCalendarAsync(
            Guid actorUserId,
            UpdateWorkCalendarRequest request,
            CancellationToken cancellationToken = default);

    // API-029
    Task<CalendarServiceResult<
        IReadOnlyList<CalendarPolicyVersionResponse>>>
        GetVersionsAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default);

    // API-030
    Task<CalendarServiceResult<CalendarImpactPreviewResponse>>
        PreviewImpactAsync(
            Guid actorUserId,
            CalendarImpactPreviewRequest request,
            CancellationToken cancellationToken = default);
}
