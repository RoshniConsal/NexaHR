using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Attendance;
using NexaHR.Application.Interfaces.Attendance;

namespace NexaHR.Infrastructure.Services.Attendance;

public sealed partial class AttendanceService
{
    public Task<
        AttendanceServiceResult<AttendanceSessionResponse>>
        ClockOutAsync(
            Guid actorUserId,
            ClockOutRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            AttendanceSessionResponse>(
            async ct =>
            {
                var scope =
                    await _access.ResolveReadScopeAsync(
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
                    !request.AttendanceId.HasValue ||
                    request.AttendanceId.Value == Guid.Empty)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.ValidationError,
                            "INVALID_ATTENDANCE_ID",
                            "A valid attendance ID is required.");
                }

                if (!AttendanceValidation.TryDecodeRowVersion(
                        request.RowVersion,
                        out var suppliedRowVersion))
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.ValidationError,
                            "INVALID_ATTENDANCE_ROW_VERSION",
                            "A valid attendance row version is required.");
                }

                // Ownership is enforced in the database query.
                // HR cannot clock out another employee.
                var session =
                    await _db.AttendanceSessions
                        .SingleOrDefaultAsync(
                            x =>
                                x.Id == request.AttendanceId.Value &&
                                x.EmployeeId == employee.Id,
                            ct);

                if (session is null)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.NotFound,
                            "ATTENDANCE_NOT_FOUND",
                            "The attendance session was not found.");
                }

                if (session.ClockOutAtUtc.HasValue)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.Conflict,
                            "ATTENDANCE_ALREADY_CLOSED",
                            "The attendance session is already closed.");
                }

                if (!AttendanceValidation.MatchesRowVersion(
                        session.RowVersion,
                        suppliedRowVersion))
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.Conflict,
                            "ATTENDANCE_ROW_VERSION_CONFLICT",
                            "Attendance data has changed. " +
                            "Refresh the record and try again.");
                }

                // Use one trusted server timestamp.
                var now = DateTimeOffset.UtcNow;

                var businessDate =
                    AttendanceCalendarContext.GetBusinessDate(now);

                if (session.BusinessDate > businessDate ||
                    session.BusinessDate < employee.JoiningDate)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.Conflict,
                            "INVALID_ATTENDANCE_BUSINESS_DATE",
                            "The attendance business date is invalid.");
                }

                // ATT-01: Overnight sessions are outside scope.
                // Past incomplete sessions require approved correction.
                if (session.BusinessDate < businessDate)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.Conflict,
                            "ATTENDANCE_CORRECTION_REQUIRED",
                            "A previous-day incomplete attendance " +
                            "session requires an approved correction.");
                }

                if (!AttendanceValidation.IsValidClockOut(
                        session.ClockInAtUtc,
                        now.UtcDateTime))
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.Conflict,
                            "INVALID_CLOCK_OUT_TIME",
                            "Clock-out must occur after clock-in.");
                }

                // Preserve the original calendar policy.
                // Do not recalculate historical attendance flags.
                var policyVersionNumber =
                    await _db.CalendarPolicyVersions
                        .AsNoTracking()
                        .Where(
                            x => x.Id ==
                                session.CalendarPolicyVersionId)
                        .Select(x => (int?)x.VersionNumber)
                        .SingleOrDefaultAsync(ct);

                if (!policyVersionNumber.HasValue)
                {
                    return AttendanceServiceResult<
                        AttendanceSessionResponse>.Fail(
                            AttendanceResultStatus.Conflict,
                            "ATTENDANCE_CALENDAR_UNAVAILABLE",
                            "The original attendance calendar " +
                            "policy is unavailable.");
                }

                // Explicit optimistic concurrency protection.
                _db.Entry(session)
                    .Property(x => x.RowVersion)
                    .OriginalValue = suppliedRowVersion;

                session.ClockOutAtUtc = now.UtcDateTime;

                session.UpdatedAtUtc = now.UtcDateTime;

                session.UpdatedByUserId = actorUserId;

                _audit.StageClockOut(
                    actorUserId,
                    scope.Data!.Role,
                    session);

                // Attendance and audit are saved atomically.
                await _db.SaveChangesAsync(ct);

                return AttendanceServiceResult<
                    AttendanceSessionResponse>.Ok(
                        AttendanceResponseMapper.Map(
                            session,
                            policyVersionNumber.Value));
            },
            cancellationToken);
    }
}
