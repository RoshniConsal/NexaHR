using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Attendance;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Attendance;

public sealed partial class AttendanceService
{
    public Task<
        AttendanceServiceResult<AttendanceSessionResponse>>
        ClockInAsync(
            Guid actorUserId,
            ClockInRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            AttendanceSessionResponse>(
            async ct =>
            {
                var scope = await _access.ResolveReadScopeAsync(
                    actorUserId,
                    null,
                    ct);

                if (!scope.IsSuccess)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            scope.Status,
                            scope.ErrorCode!,
                            scope.Message!);
                }

                var employeeResult =
                    await _access.ResolveOwnEmployeeAsync(
                        actorUserId,
                        ct);

                if (!employeeResult.IsSuccess)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            employeeResult.Status,
                            employeeResult.ErrorCode!,
                            employeeResult.Message!);
                }

                var employee = employeeResult.Data!;

                if (request is null ||
                    !AttendanceValidation.TryNormalizeLocation(
                        request.Location,
                        out var location))
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.ValidationError,
                            "INVALID_ATTENDANCE_LOCATION",
                            "Attendance location must be Office, Remote or Hybrid.");
                }

                // Capture one trusted server timestamp.
                var now = DateTimeOffset.UtcNow;

                var businessDate =
                    AttendanceCalendarContext.GetBusinessDate(now);

                if (businessDate < employee.JoiningDate)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.ValidationError,
                            "ATTENDANCE_BEFORE_JOINING_DATE",
                            "Attendance cannot be recorded before " +
                            "the employee joining date.");
                }

                var existingSession =
                    await _db.AttendanceSessions
                        .AsNoTracking()
                        .AnyAsync(
                            session =>
                                session.EmployeeId == employee.Id &&
                                session.BusinessDate == businessDate,
                            ct);

                if (existingSession)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.Conflict,
                            "ATTENDANCE_ALREADY_EXISTS",
                            "Attendance already exists for this date.");
                }

                // Previous-day incomplete records remain unchanged.
                // They require correction approval, but do not prevent
                // attendance on a new business date.
                // The same-day uniqueness check above remains enforced.

                var dayResult =
                    await _calendar.ResolveDayAsync(
                        businessDate,
                        ct);

                if (!dayResult.IsSuccess)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            dayResult.Status,
                            dayResult.ErrorCode!,
                            dayResult.Message!);
                }

                var day = dayResult.Data!;

                bool isOnApprovedLeave;

                try
                {
                    isOnApprovedLeave =
                        await _calendar.IsOnApprovedLeaveAsync(
                            employee.Id,
                            businessDate,
                            ct);
                }
                catch (AttendanceLeaveSnapshotException)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.Conflict,
                            "ATTENDANCE_LEAVE_SNAPSHOT_INVALID",
                            "Approved leave data is inconsistent. " +
                            "Contact HR for assistance.");
                }

                var session = new AttendanceSession
                {
                    Id = Guid.NewGuid(),

                    EmployeeId = employee.Id,

                    BusinessDate = businessDate,

                    ClockInAtUtc = now.UtcDateTime,

                    ClockOutAtUtc = null,

                    Location = location,

                    CalendarPolicyVersionId = day.Policy.Id,

                    IsWorkingDay = day.IsWorkingDay,

                    IsLate = AttendanceCalendarContext.IsLate(
                        day,
                        now),

                    IsAttendanceOnApprovedLeave =
                        isOnApprovedLeave,

                    CreatedAtUtc = now.UtcDateTime,

                    CreatedByUserId = actorUserId
                };

                _db.AttendanceSessions.Add(session);

                _audit.StageClockIn(
                    actorUserId,
                    scope.Data!.Role,
                    session);

                // Attendance and audit are saved together.
                await _db.SaveChangesAsync(ct);

                return AttendanceServiceResult<
                    AttendanceSessionResponse>.Ok(
                        AttendanceResponseMapper.Map(
                            session,
                            day.Policy.VersionNumber));
            },
            cancellationToken);
    }
}
