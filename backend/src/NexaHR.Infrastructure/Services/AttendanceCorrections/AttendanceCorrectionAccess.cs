using Microsoft.AspNetCore.Identity;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Attendance;
using NexaHR.Infrastructure.Services.Leave;

namespace NexaHR.Infrastructure.Services.AttendanceCorrections;

internal sealed record AttendanceCorrectionReadScope(
    string Role,
    string Scope,
    Guid? EmployeeId,
    string? RequesterRole,
    string? RequiredApproverRole);

internal sealed class AttendanceCorrectionAccess
{
    private static readonly string[] ReadRoles =
    [
        AppRoles.Employee,
        AppRoles.HRManager,
        AppRoles.CEO
    ];

    private static readonly string[] SubmitRoles =
    [
        AppRoles.Employee,
        AppRoles.HRManager
    ];

    private static readonly string[] DecisionRoles =
    [
        AppRoles.HRManager,
        AppRoles.CEO
    ];

    private readonly LeaveAuthorization _authorization;
    private readonly AttendanceAccess _attendanceAccess;

    public AttendanceCorrectionAccess(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users)
    {
        _authorization = new LeaveAuthorization(users);
        _attendanceAccess = new AttendanceAccess(db, users);
    }

    private async Task<AttendanceServiceResult<string>>
        AuthorizeAsync(
            Guid actorUserId,
            IReadOnlyCollection<string> roles,
            CancellationToken cancellationToken)
    {
        var result = await _authorization.AuthorizeAsync(
            actorUserId,
            roles,
            cancellationToken);

        if (result.IsSuccess)
        {
            return AttendanceServiceResult<string>.Ok(
                result.Data!);
        }

        var status = result.Status.ToString() switch
        {
            "Unauthorized" =>
                AttendanceResultStatus.Unauthorized,

            "Forbidden" =>
                AttendanceResultStatus.Forbidden,

            "NotFound" =>
                AttendanceResultStatus.NotFound,

            "ValidationError" =>
                AttendanceResultStatus.ValidationError,

            _ => AttendanceResultStatus.Forbidden
        };

        return AttendanceServiceResult<string>.Fail(
            status,
            result.ErrorCode ?? "CORRECTION_ACCESS_DENIED",
            result.Message ?? "Access denied.");
    }

    public Task<AttendanceServiceResult<string>>
        AuthorizeSubmissionAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        return AuthorizeAsync(
            actorUserId,
            SubmitRoles,
            cancellationToken);
    }

    public Task<AttendanceServiceResult<Employee>>
        ResolveOwnEmployeeAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        return _attendanceAccess.ResolveOwnEmployeeAsync(
            actorUserId,
            cancellationToken);
    }

    public static string GetRequiredApproverRole(
        string requesterRole)
    {
        return requesterRole switch
        {
            AppRoles.Employee => AppRoles.HRManager,
            AppRoles.HRManager => AppRoles.CEO,

            _ => throw new InvalidOperationException(
                "Invalid correction requester role.")
        };
    }

    public async Task<
        AttendanceServiceResult<AttendanceCorrectionReadScope>>
        ResolveReadScopeAsync(
            Guid actorUserId,
            string? requestedScope,
            Guid? requestedEmployeeId,
            CancellationToken cancellationToken = default)
    {
        var authorization = await AuthorizeAsync(
            actorUserId,
            ReadRoles,
            cancellationToken);

        if (!authorization.IsSuccess)
        {
            return AttendanceServiceResult<
                AttendanceCorrectionReadScope>.Fail(
                    authorization.Status,
                    authorization.ErrorCode!,
                    authorization.Message!);
        }

        var role = authorization.Data!;

        var defaultScope = role == AppRoles.CEO
            ? AttendanceCorrectionValidation.InboxScope
            : AttendanceCorrectionValidation.OwnScope;

        if (!AttendanceCorrectionValidation.TryNormalizeScope(
                requestedScope,
                defaultScope,
                out var scope))
        {
            return AttendanceServiceResult<
                AttendanceCorrectionReadScope>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "CORRECTION_INVALID_SCOPE",
                    "Scope must be Own or Inbox.");
        }

        if (requestedEmployeeId == Guid.Empty)
        {
            return AttendanceServiceResult<
                AttendanceCorrectionReadScope>.Fail(
                    AttendanceResultStatus.ValidationError,
                    "CORRECTION_INVALID_EMPLOYEE_ID",
                    "Employee ID is invalid.");
        }

        if (scope == AttendanceCorrectionValidation.OwnScope)
        {
            if (role == AppRoles.CEO)
            {
                return AttendanceServiceResult<
                    AttendanceCorrectionReadScope>.Fail(
                        AttendanceResultStatus.Forbidden,
                        "CORRECTION_OWN_SCOPE_DENIED",
                        "This role cannot access own corrections.");
            }

            var employee = await ResolveOwnEmployeeAsync(
                actorUserId,
                cancellationToken);

            if (!employee.IsSuccess)
            {
                return AttendanceServiceResult<
                    AttendanceCorrectionReadScope>.Fail(
                        employee.Status,
                        employee.ErrorCode!,
                        employee.Message!);
            }

            if (requestedEmployeeId.HasValue &&
                requestedEmployeeId.Value != employee.Data!.Id)
            {
                return AttendanceServiceResult<
                    AttendanceCorrectionReadScope>.Fail(
                        AttendanceResultStatus.Forbidden,
                        "CORRECTION_EMPLOYEE_SCOPE_DENIED",
                        "Access to another employee is denied.");
            }

            return AttendanceServiceResult<
                AttendanceCorrectionReadScope>.Ok(
                    new AttendanceCorrectionReadScope(
                        role,
                        scope,
                        employee.Data!.Id,
                        null,
                        null));
        }

        if (role == AppRoles.Employee)
        {
            return AttendanceServiceResult<
                AttendanceCorrectionReadScope>.Fail(
                    AttendanceResultStatus.Forbidden,
                    "CORRECTION_INBOX_DENIED",
                    "This role cannot access approval inboxes.");
        }

        var requesterRole = role == AppRoles.HRManager
            ? AppRoles.Employee
            : AppRoles.HRManager;

        return AttendanceServiceResult<
            AttendanceCorrectionReadScope>.Ok(
                new AttendanceCorrectionReadScope(
                    role,
                    scope,
                    requestedEmployeeId,
                    requesterRole,
                    role));
    }

    public async Task<AttendanceServiceResult<string>>
        AuthorizeDetailAsync(
            Guid actorUserId,
            AttendanceCorrectionRequest correction,
            Guid employeeUserId,
            CancellationToken cancellationToken = default)
    {
        var authorization = await AuthorizeAsync(
            actorUserId,
            ReadRoles,
            cancellationToken);

        if (!authorization.IsSuccess)
        {
            return authorization;
        }

        var role = authorization.Data!;

        if (role != AppRoles.CEO &&
            actorUserId == employeeUserId)
        {
            var employee = await ResolveOwnEmployeeAsync(
                actorUserId,
                cancellationToken);

            if (employee.IsSuccess &&
                employee.Data!.Id == correction.EmployeeId)
            {
                return authorization;
            }
        }

        if (actorUserId != employeeUserId &&
            IsIndependentApprover(role, correction))
        {
            return authorization;
        }

        return AttendanceServiceResult<string>.Fail(
            AttendanceResultStatus.NotFound,
            "CORRECTION_NOT_FOUND",
            "Attendance correction was not found.");
    }

    public async Task<AttendanceServiceResult<string>>
        AuthorizeDecisionAsync(
            Guid actorUserId,
            AttendanceCorrectionRequest correction,
            Guid employeeUserId,
            CancellationToken cancellationToken = default)
    {
        var authorization = await AuthorizeAsync(
            actorUserId,
            DecisionRoles,
            cancellationToken);

        if (!authorization.IsSuccess)
        {
            return authorization;
        }

        if (actorUserId == employeeUserId ||
            actorUserId == correction.CreatedByUserId)
        {
            return AttendanceServiceResult<string>.Fail(
                AttendanceResultStatus.Forbidden,
                "CORRECTION_SELF_APPROVAL_DENIED",
                "You cannot decide your own correction.");
        }

        if (!IsIndependentApprover(
                authorization.Data!,
                correction))
        {
            return AttendanceServiceResult<string>.Fail(
                AttendanceResultStatus.Forbidden,
                "CORRECTION_APPROVER_DENIED",
                "You are not the required approver.");
        }

        return authorization;
    }

    private static bool IsIndependentApprover(
        string role,
        AttendanceCorrectionRequest correction)
    {
        return
            (role == AppRoles.HRManager &&
             correction.RequesterRole == AppRoles.Employee &&
             correction.RequiredApproverRole ==
                 AppRoles.HRManager)
            ||
            (role == AppRoles.CEO &&
             correction.RequesterRole == AppRoles.HRManager &&
             correction.RequiredApproverRole ==
                 AppRoles.CEO);
    }
}
