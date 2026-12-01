namespace NexaHR.Domain.Constants;

public static class CalendarDefaults
{
    public const string BusinessTimeZone = "Asia/Colombo";

    public const int GraceMinutes = 10;

    // Sunday = bit 0, Monday = bit 1, ... Saturday = bit 6.
    public const int WorkingDaysMask = 62;

    public static TimeOnly StandardStartTime =>
        new(9, 0);

    public static bool IsValidWorkingDaysMask(int mask)
        => mask >= 1 && mask <= 127;

    public static bool IsWorkingDay(
        int mask,
        DayOfWeek day)
    {
        if (!IsValidWorkingDaysMask(mask))
        {
            throw new ArgumentOutOfRangeException(
                nameof(mask));
        }

        if ((int)day < 0 || (int)day > 6)
        {
            throw new ArgumentOutOfRangeException(
                nameof(day));
        }

        return (mask & (1 << (int)day)) != 0;
    }
}
