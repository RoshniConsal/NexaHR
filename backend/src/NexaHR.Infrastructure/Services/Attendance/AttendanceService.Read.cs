using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Attendance;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Attendance;

public sealed partial class AttendanceService
{
    public async Task<
        AttendanceServiceResult<AttendancePageResponse>>
        GetAttendanceAsync(
            Guid actorUserId,
            AttendanceQuery query,
            CancellationToken cancellationToken = default)
    {
        var scope = await _access.ResolveReadScopeAsync(
            actorUserId,
            query?.EmployeeId,
            cancellationToken);

        if (!scope.IsSuccess)
        {
            return AttendanceServiceResult<
                AttendancePageResponse>.Fail(
                    scope.Status,
                    scope.ErrorCode!,
                    scope.Message!);
        }

        if (query is null)
        {
            return AttendanceServiceResult<
                AttendancePageResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "INVALID_ATTENDANCE_QUERY",
                    "Attendance query is required.");
        }

        var today =
            AttendanceCalendarContext.GetBusinessDate(
                DateTimeOffset.UtcNow);

        if (!AttendanceValidation.IsValidDateRange(
                query.FromDate,
                query.ToDate,
                today))
        {
            return AttendanceServiceResult<
                AttendancePageResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "INVALID_ATTENDANCE_DATE_RANGE",
                    "The attendance date range is invalid.");
        }

        if (!AttendanceValidation.TryGetPaginationOffset(
                query.Page,
                query.PageSize,
                out var offset))
        {
            return AttendanceServiceResult<
                AttendancePageResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "INVALID_ATTENDANCE_PAGINATION",
                    "Page must be positive and page size " +
                    "must be between 1 and 100.");
        }

        if (query.DepartmentId == Guid.Empty)
        {
            return AttendanceServiceResult<
                AttendancePageResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "INVALID_DEPARTMENT_ID",
                    "Department ID must not be empty.");
        }

        if (query.DepartmentId.HasValue &&
            scope.Data!.Role != AppRoles.HRManager)
        {
            return AttendanceServiceResult<
                AttendancePageResponse>.Fail(
                    AttendanceResultStatus.Forbidden,
                    "ATTENDANCE_DEPARTMENT_FILTER_FORBIDDEN",
                    "Department filtering is restricted to HR.");
        }

        IQueryable<AttendanceSession> records =
            _db.AttendanceSessions.AsNoTracking();

        // Always apply authorization scope first.
        if (scope.Data!.EmployeeId.HasValue)
        {
            var employeeId =
                scope.Data.EmployeeId.Value;

            records = records.Where(
                x => x.EmployeeId == employeeId);
        }

        if (query.DepartmentId.HasValue)
        {
            var departmentId =
                query.DepartmentId.Value;

            records = records.Where(
                x => x.Employee.DepartmentId ==
                     departmentId);
        }

        if (query.FromDate.HasValue)
        {
            var fromDate = query.FromDate.Value;

            records = records.Where(
                x => x.BusinessDate >= fromDate);
        }

        if (query.ToDate.HasValue)
        {
            var toDate = query.ToDate.Value;

            records = records.Where(
                x => x.BusinessDate <= toDate);
        }

        if (query.IsLate.HasValue)
        {
            var isLate = query.IsLate.Value;

            records = records.Where(
                x => x.IsLate == isLate);
        }

        if (query.IsOpen.HasValue)
        {
            records = query.IsOpen.Value
                ? records.Where(
                    x => x.ClockOutAtUtc == null)
                : records.Where(
                    x => x.ClockOutAtUtc != null);
        }

        if (query.IsAttendanceOnApprovedLeave.HasValue)
        {
            var isException =
                query.IsAttendanceOnApprovedLeave.Value;

            records = records.Where(
                x => x.IsAttendanceOnApprovedLeave ==
                     isException);
        }

        var totalCount = await records.CountAsync(
            cancellationToken);

        var pageRecords = await records
            .Include(x => x.CalendarPolicyVersion)
            .OrderByDescending(x => x.BusinessDate)
            .ThenByDescending(x => x.ClockInAtUtc)
            .ThenBy(x => x.Id)
            .Skip(offset)
            .Take(query.PageSize)
            .ToListAsync(cancellationToken);

        var items = pageRecords
            .Select(x =>
                AttendanceResponseMapper.Map(
                    x,
                    x.CalendarPolicyVersion.VersionNumber))
            .ToList();

        return AttendanceServiceResult<
            AttendancePageResponse>.Ok(
                new AttendancePageResponse(
                    query.Page,
                    query.PageSize,
                    totalCount,
                    items));
    }

    public async Task<
        AttendanceServiceResult<AttendanceSessionResponse>>
        GetAttendanceByIdAsync(
            Guid actorUserId,
            Guid attendanceId,
            CancellationToken cancellationToken = default)
    {
        var scope = await _access.ResolveReadScopeAsync(
            actorUserId,
            null,
            cancellationToken);

        if (!scope.IsSuccess)
        {
            return AttendanceServiceResult<
                AttendanceSessionResponse>.Fail(
                    scope.Status,
                    scope.ErrorCode!,
                    scope.Message!);
        }

        if (!AttendanceValidation.IsValidIdentity(
                attendanceId))
        {
            return AttendanceServiceResult<
                AttendanceSessionResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "INVALID_ATTENDANCE_ID",
                    "A valid attendance ID is required.");
        }

        IQueryable<AttendanceSession> records =
            _db.AttendanceSessions
                .AsNoTracking()
                .Where(x => x.Id == attendanceId);

        // Employees cannot retrieve another employee's record.
        if (scope.Data!.EmployeeId.HasValue)
        {
            var employeeId =
                scope.Data.EmployeeId.Value;

            records = records.Where(
                x => x.EmployeeId == employeeId);
        }

        var session = await records
            .Include(x => x.CalendarPolicyVersion)
            .SingleOrDefaultAsync(cancellationToken);

        if (session is null)
        {
            return AttendanceServiceResult<
                AttendanceSessionResponse>.Fail(
                    AttendanceResultStatus.NotFound,
                    "ATTENDANCE_NOT_FOUND",
                    "The attendance session was not found.");
        }

        return AttendanceServiceResult<
            AttendanceSessionResponse>.Ok(
                AttendanceResponseMapper.Map(
                    session,
                    session.CalendarPolicyVersion.VersionNumber));
    }
}
