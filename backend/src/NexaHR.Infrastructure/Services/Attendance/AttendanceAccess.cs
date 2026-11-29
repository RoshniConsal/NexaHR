using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Leave;

namespace NexaHR.Infrastructure.Services.Attendance;

internal sealed record AttendanceReadScope(
    string Role,
    Guid? EmployeeId);

internal sealed class AttendanceAccess
{
    private readonly NexaHRDbContext _db;

    private readonly LeaveAuthorization _authorization;

    private static readonly string[] StaffRoles =
    [
        AppRoles.Employee,
        AppRoles.HRManager
    ];

    internal AttendanceAccess(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users)
    {
        _db = db;

        _authorization = new LeaveAuthorization(users);
    }

    internal async Task<AttendanceServiceResult<Employee>>
        ResolveOwnEmployeeAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        var authorization =
            await AuthorizeAsync(
                actorUserId,
                StaffRoles,
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return AttendanceServiceResult<Employee>.Fail(
                authorization.Status,
                authorization.ErrorCode!,
                authorization.Message!);
        }

        var employee = await _db.Employees
            .AsNoTracking()
            .SingleOrDefaultAsync(
                e => e.UserId == actorUserId &&
                     e.IsActive,
                cancellationToken);

        if (employee is null)
        {
            return AttendanceServiceResult<Employee>.Fail(
                AttendanceResultStatus.Forbidden,
                "EMPLOYEE_PROFILE_REQUIRED",
                "An active employee profile is required.");
        }

        return AttendanceServiceResult<Employee>.Ok(employee);
    }

    internal async Task<AttendanceServiceResult<AttendanceReadScope>>
        ResolveReadScopeAsync(
            Guid actorUserId,
            Guid? requestedEmployeeId,
            CancellationToken cancellationToken = default)
    {
        var authorization =
            await AuthorizeAsync(
                actorUserId,
                StaffRoles,
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return AttendanceServiceResult<AttendanceReadScope>.Fail(
                authorization.Status,
                authorization.ErrorCode!,
                authorization.Message!);
        }

        if (requestedEmployeeId == Guid.Empty)
        {
            return AttendanceServiceResult<AttendanceReadScope>.Fail(
                AttendanceResultStatus.ValidationError,
                "INVALID_EMPLOYEE_ID",
                "Employee ID must not be empty.");
        }

        if (authorization.Data == AppRoles.HRManager)
        {
            return AttendanceServiceResult<AttendanceReadScope>.Ok(
                new AttendanceReadScope(
                    AppRoles.HRManager,
                    requestedEmployeeId));
        }

        var employee = await _db.Employees
            .AsNoTracking()
            .SingleOrDefaultAsync(
                e => e.UserId == actorUserId &&
                     e.IsActive,
                cancellationToken);

        if (employee is null)
        {
            return AttendanceServiceResult<AttendanceReadScope>.Fail(
                AttendanceResultStatus.Forbidden,
                "EMPLOYEE_PROFILE_REQUIRED",
                "An active employee profile is required.");
        }

        if (requestedEmployeeId.HasValue &&
            requestedEmployeeId.Value != employee.Id)
        {
            return AttendanceServiceResult<AttendanceReadScope>.Fail(
                AttendanceResultStatus.Forbidden,
                "ATTENDANCE_ACCESS_DENIED",
                "Access to another employee's attendance is forbidden.");
        }

        return AttendanceServiceResult<AttendanceReadScope>.Ok(
            new AttendanceReadScope(
                AppRoles.Employee,
                employee.Id));
    }

    internal Task<AttendanceServiceResult<string>>
        AuthorizeTeamTodayAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        return AuthorizeAsync(
            actorUserId,
            new[] { AppRoles.HRManager },
            cancellationToken);
    }

    private async Task<AttendanceServiceResult<string>>
        AuthorizeAsync(
            Guid actorUserId,
            IReadOnlyCollection<string> allowedRoles,
            CancellationToken cancellationToken)
    {
        var result = await _authorization.AuthorizeAsync(
            actorUserId,
            allowedRoles,
            cancellationToken);

        if (result.IsSuccess &&
            result.Data is not null)
        {
            return AttendanceServiceResult<string>.Ok(
                result.Data);
        }

        var status = result.Status switch
        {
            LeaveResultStatus.Unauthorized =>
                AttendanceResultStatus.Unauthorized,

            LeaveResultStatus.Forbidden =>
                AttendanceResultStatus.Forbidden,

            LeaveResultStatus.ValidationError =>
                AttendanceResultStatus.ValidationError,

            _ => AttendanceResultStatus.Forbidden
        };

        return AttendanceServiceResult<string>.Fail(
            status,
            result.ErrorCode ?? "ATTENDANCE_ACCESS_DENIED",
            result.Message ?? "Attendance access is forbidden.");
    }
}
