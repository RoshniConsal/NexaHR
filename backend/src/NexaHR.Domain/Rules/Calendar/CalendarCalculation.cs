using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Domain.Rules.Calendar;

public static class CalendarCalculation
{
    public static CalendarPolicyVersion ResolvePolicy(
        IEnumerable<CalendarPolicyVersion> versions,
        DateOnly businessDate)
    {
        ArgumentNullException.ThrowIfNull(versions);

        return versions
            .Where(x => x.EffectiveFrom <= businessDate)
            .OrderByDescending(x => x.EffectiveFrom)
            .ThenByDescending(x => x.VersionNumber)
            .FirstOrDefault()
            ?? throw new InvalidOperationException(
                "No calendar policy exists for the business date.");
    }

    public static bool IsHoliday(
        CalendarPolicyVersion policy,
        DateOnly businessDate)
    {
        ArgumentNullException.ThrowIfNull(policy);

        return policy.Holidays.Any(
            x => x.HolidayDate == businessDate);
    }

    public static bool IsWorkingDay(
        CalendarPolicyVersion policy,
        DateOnly businessDate)
    {
        ArgumentNullException.ThrowIfNull(policy);

        return CalendarDefaults.IsWorkingDay(
                   policy.WorkingDaysMask,
                   businessDate.DayOfWeek)
               && !IsHoliday(policy, businessDate);
    }

    public static int CountWorkingDays(
        IEnumerable<CalendarPolicyVersion> versions,
        DateOnly startDate,
        DateOnly endDate)
    {
        ArgumentNullException.ThrowIfNull(versions);

        if (endDate < startDate)
        {
            throw new ArgumentException(
                "The end date must not precede the start date.");
        }

        var orderedVersions = versions
            .OrderByDescending(x => x.EffectiveFrom)
            .ThenByDescending(x => x.VersionNumber)
            .ToArray();

        var count = 0;

        for (var day = startDate.DayNumber;
             day <= endDate.DayNumber;
             day++)
        {
            var date = DateOnly.FromDayNumber(day);

            var policy = orderedVersions
                .FirstOrDefault(x => x.EffectiveFrom <= date)
                ?? throw new InvalidOperationException(
                    "No calendar policy exists for the business date.");

            if (IsWorkingDay(policy, date))
            {
                count++;
            }
        }

        return count;
    }

    public static TimeOnly GetLateThreshold(
        CalendarPolicyVersion policy)
    {
        ArgumentNullException.ThrowIfNull(policy);

        if (policy.GraceMinutes < 0 ||
            policy.GraceMinutes > 1439)
        {
            throw new InvalidOperationException(
                "The attendance grace period is invalid.");
        }

        var thresholdTicks =
            policy.StandardStartTime.Ticks +
            (long)policy.GraceMinutes *
            TimeSpan.TicksPerMinute;

        if (thresholdTicks >= TimeSpan.TicksPerDay)
        {
            throw new InvalidOperationException(
                "The late threshold exceeds the business date.");
        }

        return new TimeOnly(thresholdTicks);
    }

    public static bool IsLateClockIn(
        CalendarPolicyVersion policy,
        DateOnly businessDate,
        TimeOnly localClockInTime)
    {
        ArgumentNullException.ThrowIfNull(policy);

        if (!IsWorkingDay(policy, businessDate))
        {
            return false;
        }

        return localClockInTime >
               GetLateThreshold(policy);
    }
}
