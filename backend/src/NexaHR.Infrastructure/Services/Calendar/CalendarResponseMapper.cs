using NexaHR.Application.DTOs.Calendar;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Calendar;

internal static class CalendarResponseMapper
{
    public static IReadOnlyList<DayOfWeek>
        GetWorkingDays(int mask)
    {
        return Enumerable.Range(1, 7)
            .Select(day => (DayOfWeek)(day % 7))
            .Where(day =>
                CalendarDefaults.IsWorkingDay(mask, day))
            .ToArray();
    }

    public static WorkCalendarResponse ToCalendar(
        CalendarPolicyVersion version)
    {
        return new WorkCalendarResponse
        {
            Id = version.Id,
            VersionNumber = version.VersionNumber,
            EffectiveFrom = version.EffectiveFrom,
            WorkingDays = GetWorkingDays(
                version.WorkingDaysMask),
            StandardStartTime = version.StandardStartTime,
            GraceMinutes = version.GraceMinutes,
            BusinessTimeZone = version.BusinessTimeZone,
            RowVersion = Convert.ToBase64String(
                version.RowVersion)
        };
    }

    public static HolidayResponse ToHoliday(
        CalendarHoliday holiday,
        CalendarPolicyVersion version)
    {
        return new HolidayResponse
        {
            HolidayId = holiday.HolidayId,
            HolidayDate = holiday.HolidayDate,
            Name = holiday.Name,
            CalendarPolicyVersionId = version.Id,
            CalendarVersionNumber = version.VersionNumber
        };
    }

    public static CalendarPolicyVersionResponse ToVersion(
        CalendarPolicyVersion version,
        Guid? currentlyEffectiveId)
    {
        return new CalendarPolicyVersionResponse
        {
            Id = version.Id,
            VersionNumber = version.VersionNumber,
            EffectiveFrom = version.EffectiveFrom,
            WorkingDays = GetWorkingDays(
                version.WorkingDaysMask),
            StandardStartTime = version.StandardStartTime,
            GraceMinutes = version.GraceMinutes,
            BusinessTimeZone = version.BusinessTimeZone,
            ChangeReason = version.ChangeReason,
            CreatedAtUtc = DateTime.SpecifyKind(
                version.CreatedAtUtc,
                DateTimeKind.Utc),
            CreatedByUserId = version.CreatedByUserId,
            RowVersion = Convert.ToBase64String(
                version.RowVersion),
            IsCurrentlyEffective =
                version.Id == currentlyEffectiveId,
            Holidays = version.Holidays
                .OrderBy(x => x.HolidayDate)
                .ThenBy(x => x.Name)
                .Select(x => ToHoliday(x, version))
                .ToArray()
        };
    }
}
