using NexaHR.Application.DTOs.Calendar;

namespace NexaHR.Application.Interfaces.Calendar;

public interface IHolidayService
{
    // API-031
    Task<CalendarServiceResult<IReadOnlyList<HolidayResponse>>>
        GetHolidaysAsync(
            Guid actorUserId,
            int year,
            CancellationToken cancellationToken = default);

    // API-032
    Task<CalendarServiceResult<CalendarChangeResponse>>
        CreateHolidayAsync(
            Guid actorUserId,
            CreateHolidayRequest request,
            CancellationToken cancellationToken = default);

    // API-033
    Task<CalendarServiceResult<CalendarChangeResponse>>
        UpdateHolidayAsync(
            Guid actorUserId,
            Guid holidayId,
            UpdateHolidayRequest request,
            CancellationToken cancellationToken = default);

    // API-034
    Task<CalendarServiceResult<CalendarChangeResponse>>
        DeleteHolidayAsync(
            Guid actorUserId,
            Guid holidayId,
            DeleteHolidayRequest request,
            CancellationToken cancellationToken = default);
}
