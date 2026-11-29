using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Calendar;

internal static class CalendarWriteValidation
{
    public static bool IsValidEffectiveDate(
        DateOnly? effectiveFrom,
        DateOnly businessToday)
    {
        return effectiveFrom.HasValue &&
               effectiveFrom.Value > businessToday;
    }

    public static bool TryGetWorkingDaysMask(
        IReadOnlyCollection<DayOfWeek>? workingDays,
        out int mask)
    {
        mask = 0;

        if (workingDays is null ||
            workingDays.Count < 1 ||
            workingDays.Count > 7)
        {
            return false;
        }

        var seen = new HashSet<DayOfWeek>();
        var calculatedMask = 0;

        foreach (var day in workingDays)
        {
            var value = (int)day;

            if (value < 0 ||
                value > 6 ||
                !seen.Add(day))
            {
                return false;
            }

            calculatedMask |= 1 << value;
        }

        if (!CalendarDefaults.IsValidWorkingDaysMask(
                calculatedMask))
        {
            return false;
        }

        mask = calculatedMask;
        return true;
    }

    public static bool IsValidAttendancePolicy(
        TimeOnly? standardStartTime,
        int? graceMinutes)
    {
        if (!standardStartTime.HasValue ||
            !graceMinutes.HasValue ||
            graceMinutes.Value < 0 ||
            graceMinutes.Value > 1439)
        {
            return false;
        }

        var start = standardStartTime.Value;

        // SQL calendar policy stores whole seconds.
        if (start.Ticks % TimeSpan.TicksPerSecond != 0)
        {
            return false;
        }

        var cutoffTicks =
            start.Ticks +
            (long)graceMinutes.Value *
            TimeSpan.TicksPerMinute;

        // The late threshold must remain within
        // the same business date.
        return cutoffTicks < TimeSpan.TicksPerDay;
    }

    public static bool TryNormalizeChangeReason(
        string? value,
        out string reason)
    {
        reason = value?.Trim() ?? string.Empty;

        return reason.Length >= 1 &&
               reason.Length <= 500;
    }

    public static bool TryNormalizeHolidayName(
        string? value,
        out string name)
    {
        name = value?.Trim() ?? string.Empty;

        return name.Length >= 1 &&
               name.Length <= 200;
    }

    public static bool TryDecodeRowVersion(
        string? value,
        out byte[] rowVersion)
    {
        rowVersion = [];

        if (string.IsNullOrWhiteSpace(value) ||
            value.Length != 12)
        {
            return false;
        }

        try
        {
            var decoded =
                Convert.FromBase64String(value);

            if (decoded.Length != 8 ||
                Convert.ToBase64String(decoded) != value)
            {
                return false;
            }

            rowVersion = decoded;
            return true;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    public static bool MatchesRowVersion(
        CalendarPolicyVersion version,
        byte[] expectedRowVersion)
    {
        return expectedRowVersion.Length == 8 &&
               version.RowVersion.Length == 8 &&
               version.RowVersion
                   .SequenceEqual(expectedRowVersion);
    }

    public static bool CanAppendRevision(
        CalendarPolicyVersion latestVersion,
        DateOnly effectiveFrom)
    {
        // Prevent inserting an earlier effective
        // revision behind an existing scheduled version.
        return effectiveFrom >=
               latestVersion.EffectiveFrom;
    }

    public static bool IsValidHolidayDate(
        DateOnly holidayDate,
        DateOnly effectiveFrom,
        DateOnly businessToday)
    {
        return holidayDate > businessToday &&
               holidayDate >= effectiveFrom;
    }
}
