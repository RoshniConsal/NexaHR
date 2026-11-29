using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Attendance;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Attendance;

public sealed partial class AttendanceService
{
    public async Task<
        AttendanceServiceResult<TeamTodayResponse>>
        GetTeamTodayAsync(
            Guid actorUserId,
            TeamTodayQuery query,
            CancellationToken cancellationToken = default)
    {
        var authorization =
            await _access.AuthorizeTeamTodayAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return AttendanceServiceResult<
                TeamTodayResponse>.Fail(
                    authorization.Status,
                    authorization.ErrorCode!,
                    authorization.Message!);
        }

        if (query is null)
        {
            return AttendanceServiceResult<
                TeamTodayResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "INVALID_TEAM_TODAY_QUERY",
                    "Team Today query is required.");
        }

        if (query.DepartmentId == Guid.Empty)
        {
            return AttendanceServiceResult<
                TeamTodayResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "INVALID_DEPARTMENT_ID",
                    "Department ID must not be empty.");
        }

        if (!AttendanceValidation.TryGetPaginationOffset(
                query.Page,
                query.PageSize,
                out var offset))
        {
            return AttendanceServiceResult<
                TeamTodayResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "INVALID_ATTENDANCE_PAGINATION",
                    "Page must be positive and page size " +
                    "must be between 1 and 100.");
        }

        var search = query.Search?.Trim();

        if (query.Search is { Length: > 150 } ||
            (query.Search?.Any(char.IsControl) ?? false))
        {
            return AttendanceServiceResult<
                TeamTodayResponse>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "INVALID_TEAM_TODAY_SEARCH",
                    "Search must not exceed 150 characters " +
                    "or contain control characters.");
        }

        var requestedStatus = query.Status?.Trim();

        string[] allowedStatuses =
        [
            AttendanceStatusCalculator.ClockedIn,
            AttendanceStatusCalculator.ClockedOut,
            AttendanceStatusCalculator.OnApprovedLeave,
            AttendanceStatusCalculator.NotClockedIn,
            AttendanceStatusCalculator.NonWorkingDay
        ];

        if (!string.IsNullOrEmpty(requestedStatus))
        {
            requestedStatus = allowedStatuses
                .FirstOrDefault(x =>
                    string.Equals(
                        x,
                        requestedStatus,
                        StringComparison.OrdinalIgnoreCase));

            if (requestedStatus is null)
            {
                return AttendanceServiceResult<
                    TeamTodayResponse>.Fail(
                        AttendanceResultStatus.ValidationError,
                        "INVALID_TEAM_TODAY_STATUS",
                        "Unsupported Team Today status.");
            }
        }

        // Capture one business date for the entire response.
        var now = DateTimeOffset.UtcNow;

        var today =
            AttendanceCalendarContext.GetBusinessDate(now);

        var dayResult =
            await _calendar.ResolveDayAsync(
                today,
                cancellationToken);

        if (!dayResult.IsSuccess)
        {
            return AttendanceServiceResult<
                TeamTodayResponse>.Fail(
                    dayResult.Status,
                    dayResult.ErrorCode!,
                    dayResult.Message!);
        }

        var day = dayResult.Data!;

        // Include only active employees who have joined.
        var employeesQuery = _db.Employees
            .AsNoTracking()
            .Where(x =>
                x.IsActive &&
                x.JoiningDate <= today);

        if (query.DepartmentId.HasValue)
        {
            var departmentId =
                query.DepartmentId.Value;

            employeesQuery = employeesQuery.Where(
                x => x.DepartmentId == departmentId);
        }

        // Explicit joins avoid depending on navigation names.
        var employees = await (
            from employee in employeesQuery
            join user in _db.Users.AsNoTracking()
                on employee.UserId equals user.Id
            join department in _db.Departments.AsNoTracking()
                on employee.DepartmentId equals department.Id
            where user.IsActive
            orderby user.FullName,
                employee.EmployeeNumber,
                employee.Id
            select new
            {
                employee.Id,
                employee.EmployeeNumber,
                user.FullName,
                employee.DepartmentId,
                DepartmentName = department.Name
            })
            .ToListAsync(cancellationToken);

        var scopedEmployeeIds =
            employees.Select(x => x.Id).ToHashSet();

        // Load only today's attendance within the team scope.
        var attendanceRecords =
            await _db.AttendanceSessions
                .AsNoTracking()
                .Where(x =>
                    x.BusinessDate == today &&
                    employeesQuery.Any(
                        employee =>
                            employee.Id == x.EmployeeId))
                .ToListAsync(cancellationToken);

        var attendanceByEmployee =
            attendanceRecords
                .Where(x =>
                    scopedEmployeeIds.Contains(x.EmployeeId))
                .ToDictionary(x => x.EmployeeId);

        HashSet<Guid> approvedLeaveEmployees;

        try
        {
            approvedLeaveEmployees =
                await _calendar
                    .GetScopedEmployeesOnApprovedLeaveAsync(
                        today,
                        scopedEmployeeIds,
                        cancellationToken);
        }
        catch (AttendanceLeaveSnapshotException)
        {
            return AttendanceServiceResult<
                TeamTodayResponse>.Fail(
                    AttendanceResultStatus.Conflict,
                    "ATTENDANCE_LEAVE_SNAPSHOT_INVALID",
                    "Approved leave data is inconsistent. " +
                    "Contact HR for assistance.");
        }

        var members =
            new List<TeamTodayMemberResponse>(
                employees.Count);

        foreach (var employee in employees)
        {
            cancellationToken.ThrowIfCancellationRequested();

            attendanceByEmployee.TryGetValue(
                employee.Id,
                out var session);

            var hasAttendance = session is not null;

            var hasClockOut =
                session?.ClockOutAtUtc.HasValue == true;

            var isOnApprovedLeave =
                approvedLeaveEmployees.Contains(
                    employee.Id);

            // Preserve recorded attendance policy flags.
            var isWorkingDay =
                session?.IsWorkingDay ??
                (isOnApprovedLeave || day.IsWorkingDay);

            var status =
                AttendanceStatusCalculator.ResolveStatus(
                    hasAttendance,
                    hasClockOut,
                    isWorkingDay,
                    isOnApprovedLeave);

            var hasException =
                AttendanceStatusCalculator
                    .HasAttendanceException(
                        hasAttendance,
                        session?.IsAttendanceOnApprovedLeave
                            ?? false,
                        isOnApprovedLeave);

            members.Add(
                new TeamTodayMemberResponse(
                    employee.Id,
                    employee.EmployeeNumber,
                    employee.FullName,
                    employee.DepartmentId,
                    employee.DepartmentName,
                    status,
                    isWorkingDay,
                    isOnApprovedLeave,
                    session?.IsLate ?? false,
                    hasException,
                    session?.Id,
                    session is null
                        ? null
                        : DateTime.SpecifyKind(
                            session.ClockInAtUtc,
                            DateTimeKind.Utc),
                    session?.ClockOutAtUtc is DateTime clockOut
                        ? DateTime.SpecifyKind(
                            clockOut,
                            DateTimeKind.Utc)
                        : null));
        }

        // Apply search before counts and pagination.
        if (!string.IsNullOrEmpty(search))
        {
            members = members.Where(x =>
                x.FullName.Contains(
                    search,
                    StringComparison.OrdinalIgnoreCase) ||
                x.EmployeeNumber.Contains(
                    search,
                    StringComparison.OrdinalIgnoreCase))
                .ToList();
        }

        // Apply the canonical primary status filter.
        if (!string.IsNullOrEmpty(requestedStatus))
        {
            members = members.Where(x =>
                x.Status == requestedStatus)
                .ToList();
        }

        // Calculate counts across the complete filtered team,
        // not just the current page.
        var clockedIn = members.Count(
            x => x.Status ==
                AttendanceStatusCalculator.ClockedIn);

        var clockedOut = members.Count(
            x => x.Status ==
                AttendanceStatusCalculator.ClockedOut);

        var onApprovedLeave = members.Count(
            x => x.Status ==
                AttendanceStatusCalculator.OnApprovedLeave);

        var notClockedIn = members.Count(
            x => x.Status ==
                AttendanceStatusCalculator.NotClockedIn);

        var nonWorkingDay = members.Count(
            x => x.Status ==
                AttendanceStatusCalculator.NonWorkingDay);

        var primaryStatusTotal =
            clockedIn +
            clockedOut +
            onApprovedLeave +
            notClockedIn +
            nonWorkingDay;

        if (primaryStatusTotal != members.Count)
        {
            throw new InvalidOperationException(
                "Team Today status counts are inconsistent.");
        }

        var counts = new TeamTodayCountsResponse(
            members.Count,
            clockedIn,
            clockedOut,
            onApprovedLeave,
            notClockedIn,
            nonWorkingDay,
            members.Count(x => x.IsLate),
            members.Count(x => x.HasAttendanceException));

        var pageMembers = members
            .Skip(offset)
            .Take(query.PageSize)
            .ToList();

        return AttendanceServiceResult<
            TeamTodayResponse>.Ok(
                new TeamTodayResponse(
                    today,
                    CalendarDefaults.BusinessTimeZone,
                    day.Policy.Id,
                    day.Policy.VersionNumber,
                    counts,
                    query.Page,
                    query.PageSize,
                    members.Count,
                    pageMembers)
                {
                    RefreshedAtUtc = DateTime.UtcNow
                });
    }
}
