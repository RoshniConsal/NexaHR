using NexaHR.Application.DTOs.Attendance;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Attendance;

internal static class AttendanceResponseMapper
{
    internal static AttendanceSessionResponse Map(
        AttendanceSession session,
        int calendarPolicyVersionNumber)
    {
        var today = AttendanceCalendarContext.GetBusinessDate(
            DateTimeOffset.UtcNow);

        var status = AttendanceStatusCalculator.ResolveSessionStatus(
            session.BusinessDate,
            today,
            session.ClockOutAtUtc.HasValue);

        return new AttendanceSessionResponse(
            session.Id,
            session.EmployeeId,
            session.BusinessDate,
            AsUtc(session.ClockInAtUtc),
            session.ClockOutAtUtc.HasValue
                ? AsUtc(session.ClockOutAtUtc.Value)
                : null,
            session.Location,
            session.CalendarPolicyVersionId,
            calendarPolicyVersionNumber,
            session.IsWorkingDay,
            session.IsLate,
            session.IsAttendanceOnApprovedLeave,
            !session.ClockOutAtUtc.HasValue,
            AsUtc(session.CreatedAtUtc),
            session.UpdatedAtUtc.HasValue
                ? AsUtc(session.UpdatedAtUtc.Value)
                : null,
            Convert.ToBase64String(session.RowVersion))
        {
            Status = status,

            IsIncomplete =
                status == AttendanceStatusCalculator.Incomplete,

            WorkedDurationMinutes =
                session.ClockOutAtUtc.HasValue
                    ? (session.ClockOutAtUtc.Value -
                        session.ClockInAtUtc).TotalMinutes
                    : null
        };
    }

    private static DateTime AsUtc(DateTime value)
    {
        return DateTime.SpecifyKind(
            value,
            DateTimeKind.Utc);
    }
}
