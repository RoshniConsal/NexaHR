using NexaHR.Domain.Entities;

namespace NexaHR.Domain.Rules.Calendar;

public sealed record CalendarDateImpact(
    DateOnly BusinessDate,
    bool PreviousIsWorkingDay,
    bool ProposedIsWorkingDay,
    TimeOnly? PreviousLateThreshold,
    TimeOnly? ProposedLateThreshold)
{
    public bool WorkingDayChanged =>
        PreviousIsWorkingDay != ProposedIsWorkingDay;

    public bool AttendanceThresholdChanged =>
        PreviousLateThreshold != ProposedLateThreshold;
}

public sealed record CalendarRangeImpact(
    int PreviousWorkingDays,
    int ProposedWorkingDays,
    IReadOnlyList<CalendarDateImpact> ChangedDates)
{
    public bool HasWorkingDayChanges =>
        ChangedDates.Any(x => x.WorkingDayChanged);

    public bool HasAttendanceChanges =>
        ChangedDates.Any(x =>
            x.WorkingDayChanged ||
            x.AttendanceThresholdChanged);

    public bool RequiresLeaveRevalidation =>
        HasWorkingDayChanges;
}

public static class CalendarImpactComparison
{
    public static CalendarRangeImpact Compare(
        IEnumerable<CalendarPolicyVersion> existingVersions,
        CalendarPolicyVersion proposedVersion,
        DateOnly startDate,
        DateOnly endDate)
    {
        ArgumentNullException.ThrowIfNull(existingVersions);
        ArgumentNullException.ThrowIfNull(proposedVersion);

        if (endDate < startDate)
        {
            throw new ArgumentException(
                "The end date must not precede the start date.");
        }

        var existing = existingVersions
            .OrderByDescending(x => x.EffectiveFrom)
            .ThenByDescending(x => x.VersionNumber)
            .ToArray();

        if (existing.Length == 0)
        {
            throw new InvalidOperationException(
                "An existing calendar policy is required.");
        }

        if (proposedVersion.VersionNumber <=
            existing.Max(x => x.VersionNumber))
        {
            throw new ArgumentException(
                "The proposed version must be newer.");
        }

        if (proposedVersion.EffectiveFrom <
            existing.Max(x => x.EffectiveFrom))
        {
            throw new ArgumentException(
                "The proposed effective date precedes a scheduled version.");
        }

        var proposed = existing
            .Append(proposedVersion)
            .OrderByDescending(x => x.EffectiveFrom)
            .ThenByDescending(x => x.VersionNumber)
            .ToArray();

        var previousWorkingDays = 0;
        var proposedWorkingDays = 0;

        var changedDates =
            new List<CalendarDateImpact>();

        for (var day = startDate.DayNumber;
             day <= endDate.DayNumber;
             day++)
        {
            var date = DateOnly.FromDayNumber(day);

            var previousPolicy = existing
                .FirstOrDefault(x => x.EffectiveFrom <= date)
                ?? throw new InvalidOperationException(
                    "No existing calendar policy for the date.");

            var proposedPolicy = proposed
                .FirstOrDefault(x => x.EffectiveFrom <= date)
                ?? throw new InvalidOperationException(
                    "No proposed calendar policy for the date.");

            var previousWorking =
                CalendarCalculation.IsWorkingDay(
                    previousPolicy, date);

            var proposedWorking =
                CalendarCalculation.IsWorkingDay(
                    proposedPolicy, date);

            if (previousWorking)
            {
                previousWorkingDays++;
            }

            if (proposedWorking)
            {
                proposedWorkingDays++;
            }

            TimeOnly? previousThreshold =
                previousWorking
                    ? CalendarCalculation.GetLateThreshold(
                        previousPolicy)
                    : null;

            TimeOnly? proposedThreshold =
                proposedWorking
                    ? CalendarCalculation.GetLateThreshold(
                        proposedPolicy)
                    : null;

            var impact = new CalendarDateImpact(
                date,
                previousWorking,
                proposedWorking,
                previousThreshold,
                proposedThreshold);

            if (impact.WorkingDayChanged ||
                impact.AttendanceThresholdChanged)
            {
                changedDates.Add(impact);
            }
        }

        return new CalendarRangeImpact(
            previousWorkingDays,
            proposedWorkingDays,
            changedDates.AsReadOnly());
    }
}
