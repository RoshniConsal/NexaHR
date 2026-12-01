namespace NexaHR.Infrastructure.Services.Attendance;

internal static class AttendanceStatusCalculator
{
    internal const string ClockedIn = "ClockedIn";

    internal const string ClockedOut = "ClockedOut";

    internal const string OnApprovedLeave =
        "OnApprovedLeave";

    internal const string NotClockedIn =
        "NotClockedIn";

    internal const string NonWorkingDay =
        "NonWorkingDay";

    internal const string Incomplete = "Incomplete";

    internal static string ResolveSessionStatus(
        DateOnly businessDate,
        DateOnly today,
        bool hasClockOut)
    {
        if (hasClockOut)
        {
            return ClockedOut;
        }

        return businessDate < today
            ? Incomplete
            : ClockedIn;
    }

    internal static string ResolveStatus(
        bool hasAttendance,
        bool hasClockOut,
        bool isWorkingDay,
        bool isOnApprovedLeave)
    {
        if (hasClockOut && !hasAttendance)
        {
            throw new ArgumentException(
                "Clock-out requires an attendance session.");
        }

        if (hasAttendance)
        {
            return hasClockOut
                ? ClockedOut
                : ClockedIn;
        }

        if (!isWorkingDay)
        {
            return NonWorkingDay;
        }

        if (isOnApprovedLeave)
        {
            return OnApprovedLeave;
        }

        return NotClockedIn;
    }

    internal static bool HasAttendanceException(
        bool hasAttendance,
        bool isAttendanceOnApprovedLeave,
        bool isCurrentlyOnApprovedLeave)
    {
        return hasAttendance &&
               (isAttendanceOnApprovedLeave ||
                isCurrentlyOnApprovedLeave);
    }
}
