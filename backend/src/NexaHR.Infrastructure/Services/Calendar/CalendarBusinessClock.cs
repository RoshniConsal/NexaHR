using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Calendar;

internal static class CalendarBusinessClock
{
    private static readonly TimeZoneInfo BusinessZone =
        TimeZoneInfo.FindSystemTimeZoneById(
            CalendarDefaults.BusinessTimeZone);

    public static DateOnly Today =>
        GetBusinessDate(DateTimeOffset.UtcNow);

    public static DateOnly GetBusinessDate(
        DateTimeOffset timestamp)
    {
        var localTime = TimeZoneInfo.ConvertTime(
            timestamp,
            BusinessZone);

        return DateOnly.FromDateTime(
            localTime.DateTime);
    }

    public static bool IsFutureEffective(
        DateOnly effectiveFrom)
    {
        return effectiveFrom > Today;
    }
}
