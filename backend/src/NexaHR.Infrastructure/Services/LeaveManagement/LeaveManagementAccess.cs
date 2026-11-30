using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Leave;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

internal sealed record LeaveOwnEmployeeContext(
    Employee Employee,
    string Role);

internal sealed record LeaveManagementReadScope(
    string Role,
    string Scope,
    Guid? EmployeeId,
    string? RequesterRole,
    string? RequiredApproverRole);

internal sealed class LeaveManagementAccess
{
    private static readonly string[] StaffRoles =
    [
        AppRoles.Employee,
        AppRoles.HRManager
    ];

    private static readonly string[] ReadRoles =
    [
        AppRoles.Employee,
        AppRoles.HRManager,
        AppRoles.CEO
    ];

    private static readonly string[] ApproverRoles =
    [
        AppRoles.HRManager,
        AppRoles.CEO
    ];

    private readonly NexaHRDbContext _db;

    private readonly LeaveAuthorization _authorization;

    internal LeaveManagementAccess(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users)
    {
        _db = db;

        _authorization =
            new LeaveAuthorization(users);
    }

    internal static string? GetRequiredApproverRole(
        string requesterRole)
    {
        return requesterRole switch
        {
            AppRoles.Employee => AppRoles.HRManager,
            AppRoles.HRManager => AppRoles.CEO,
            _ => null
        };
    }

    internal Task<LeaveServiceResult<string>>
        AuthorizeReadAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        return _authorization.AuthorizeAsync(
            actorUserId,
            ReadRoles,
            cancellationToken);
    }

    internal async Task<
        LeaveServiceResult<LeaveOwnEmployeeContext>>
        ResolveOwnEmployeeAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        var authorization =
            await _authorization.AuthorizeAsync(
                actorUserId,
                StaffRoles,
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return ForwardFailure<
                string,
                LeaveOwnEmployeeContext>(
                    authorization);
        }

        var employee = await _db.Employees
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.UserId == actorUserId &&
                     x.IsActive,
                cancellationToken);

        if (employee is null)
        {
            return LeaveServiceResult<
                LeaveOwnEmployeeContext>.Fail(
                    LeaveResultStatus.Forbidden,
                    "EMPLOYEE_PROFILE_REQUIRED",
                    "An active employee profile is required.");
        }

        return LeaveServiceResult<
            LeaveOwnEmployeeContext>.Ok(
                new LeaveOwnEmployeeContext(
                    employee,
                    authorization.Data!));
    }

    internal async Task<
        LeaveServiceResult<LeaveManagementReadScope>>
        ResolveReadScopeAsync(
            Guid actorUserId,
            string? requestedScope,
            Guid? requestedEmployeeId,
            CancellationToken cancellationToken = default)
    {
        var authorization = await AuthorizeReadAsync(
            actorUserId,
            cancellationToken);

        if (!authorization.IsSuccess)
        {
            return ForwardFailure<
                string,
                LeaveManagementReadScope>(
                    authorization);
        }

        var role = authorization.Data!;

        var defaultScope = role == AppRoles.CEO
            ? LeaveManagementValidation.InboxScope
            : LeaveManagementValidation.OwnScope;

        if (!LeaveManagementValidation.TryNormalizeScope(
                requestedScope,
                defaultScope,
                out var scope))
        {
            return LeaveServiceResult<
                LeaveManagementReadScope>.Fail(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_SCOPE",
                    "Scope must be Own or Inbox.");
        }

        if (requestedEmployeeId == Guid.Empty)
        {
            return LeaveServiceResult<
                LeaveManagementReadScope>.Fail(
                    LeaveResultStatus.ValidationError,
                    "LEAVE_INVALID_EMPLOYEE",
                    "Employee ID is invalid.");
        }

        if (scope == LeaveManagementValidation.OwnScope)
        {
            if (role == AppRoles.CEO)
            {
                return ScopeForbidden();
            }

            var own = await ResolveOwnEmployeeAsync(
                actorUserId,
                cancellationToken);

            if (!own.IsSuccess)
            {
                return ForwardFailure<
                    LeaveOwnEmployeeContext,
                    LeaveManagementReadScope>(own);
            }

            var employeeId = own.Data!.Employee.Id;

            if (requestedEmployeeId.HasValue &&
                requestedEmployeeId.Value != employeeId)
            {
                return ScopeForbidden();
            }

            return LeaveServiceResult<
                LeaveManagementReadScope>.Ok(
                    new LeaveManagementReadScope(
                        role,
                        scope,
                        employeeId,
                        null,
                        null));
        }

        if (role == AppRoles.Employee)
        {
            return ScopeForbidden();
        }

        var requesterRole = role == AppRoles.HRManager
            ? AppRoles.Employee
            : AppRoles.HRManager;

        return LeaveServiceResult<
            LeaveManagementReadScope>.Ok(
                new LeaveManagementReadScope(
                    role,
                    scope,
                    requestedEmployeeId,
                    requesterRole,
                    role));
    }

    internal async Task<LeaveServiceResult<string>>
        AuthorizeRequestDetailAsync(
            Guid actorUserId,
            LeaveRequest request,
            Guid employeeUserId,
            CancellationToken cancellationToken = default)
    {
        var authorization = await AuthorizeReadAsync(
            actorUserId,
            cancellationToken);

        if (!authorization.IsSuccess)
        {
            return authorization;
        }

        var role = authorization.Data!;

        if (actorUserId == employeeUserId &&
            role != AppRoles.CEO)
        {
            var own = await ResolveOwnEmployeeAsync(
                actorUserId,
                cancellationToken);

            if (own.IsSuccess &&
                own.Data!.Employee.Id == request.EmployeeId)
            {
                return authorization;
            }

            return DetailNotFound();
        }

        if (!IsIndependentApprover(
                actorUserId,
                role,
                employeeUserId,
                request.CreatedByUserId,
                request.RequesterRole,
                request.RequiredApproverRole))
        {
            return DetailNotFound();
        }

        return authorization;
    }

    internal async Task<LeaveServiceResult<string>>
        AuthorizeRequestDecisionAsync(
            Guid actorUserId,
            LeaveRequest request,
            Guid employeeUserId,
            CancellationToken cancellationToken = default)
    {
        return await AuthorizeDecisionAsync(
            actorUserId,
            employeeUserId,
            request.CreatedByUserId,
            request.RequesterRole,
            request.RequiredApproverRole,
            cancellationToken);
    }

    internal async Task<LeaveServiceResult<string>>
        AuthorizeCancellationDetailAsync(
            Guid actorUserId,
            LeaveRequest request,
            LeaveCancellationRequest cancellation,
            Guid employeeUserId,
            CancellationToken cancellationToken = default)
    {
        if (cancellation.LeaveRequestId != request.Id)
        {
            return DetailNotFound();
        }

        var authorization = await AuthorizeReadAsync(
            actorUserId,
            cancellationToken);

        if (!authorization.IsSuccess)
        {
            return authorization;
        }

        var role = authorization.Data!;

        if (actorUserId == employeeUserId &&
            role != AppRoles.CEO)
        {
            var own = await ResolveOwnEmployeeAsync(
                actorUserId,
                cancellationToken);

            if (own.IsSuccess &&
                own.Data!.Employee.Id == request.EmployeeId)
            {
                return authorization;
            }

            return DetailNotFound();
        }

        if (!IsIndependentApprover(
                actorUserId,
                role,
                employeeUserId,
                cancellation.CreatedByUserId,
                cancellation.RequesterRole,
                cancellation.RequiredApproverRole))
        {
            return DetailNotFound();
        }

        return authorization;
    }

    internal async Task<LeaveServiceResult<string>>
        AuthorizeCancellationDecisionAsync(
            Guid actorUserId,
            LeaveRequest request,
            LeaveCancellationRequest cancellation,
            Guid employeeUserId,
            CancellationToken cancellationToken = default)
    {
        if (cancellation.LeaveRequestId != request.Id)
        {
            return DetailNotFound();
        }

        return await AuthorizeDecisionAsync(
            actorUserId,
            employeeUserId,
            cancellation.CreatedByUserId,
            cancellation.RequesterRole,
            cancellation.RequiredApproverRole,
            cancellationToken);
    }

    private async Task<LeaveServiceResult<string>>
        AuthorizeDecisionAsync(
            Guid actorUserId,
            Guid employeeUserId,
            Guid createdByUserId,
            string requesterRole,
            string requiredApproverRole,
            CancellationToken cancellationToken)
    {
        var authorization =
            await _authorization.AuthorizeAsync(
                actorUserId,
                ApproverRoles,
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return authorization;
        }

        if (!IsIndependentApprover(
                actorUserId,
                authorization.Data!,
                employeeUserId,
                createdByUserId,
                requesterRole,
                requiredApproverRole))
        {
            return LeaveServiceResult<string>.Fail(
                LeaveResultStatus.Forbidden,
                "LEAVE_DECISION_FORBIDDEN",
                "Independent authorized approval is required.");
        }

        return authorization;
    }

    private static bool IsIndependentApprover(
        Guid actorUserId,
        string actorRole,
        Guid employeeUserId,
        Guid createdByUserId,
        string requesterRole,
        string requiredApproverRole)
    {
        if (actorUserId == Guid.Empty ||
            employeeUserId == Guid.Empty ||
            createdByUserId == Guid.Empty)
        {
            return false;
        }

        if (actorUserId == employeeUserId ||
            actorUserId == createdByUserId)
        {
            return false;
        }

        var expectedApprover =
            GetRequiredApproverRole(requesterRole);

        return expectedApprover is not null &&
               requiredApproverRole == expectedApprover &&
               actorRole == expectedApprover;
    }

    private static LeaveServiceResult<
        LeaveManagementReadScope> ScopeForbidden()
    {
        return LeaveServiceResult<
            LeaveManagementReadScope>.Fail(
                LeaveResultStatus.Forbidden,
                "LEAVE_SCOPE_FORBIDDEN",
                "The requested leave scope is not permitted.");
    }

    private static LeaveServiceResult<string>
        DetailNotFound()
    {
        return LeaveServiceResult<string>.Fail(
            LeaveResultStatus.NotFound,
            "LEAVE_REQUEST_NOT_FOUND",
            "The requested leave record was not found.");
    }

    private static LeaveServiceResult<TTarget>
        ForwardFailure<TSource, TTarget>(
            LeaveServiceResult<TSource> source)
    {
        return LeaveServiceResult<TTarget>.Fail(
            source.Status,
            source.ErrorCode ?? "LEAVE_ACCESS_FAILED",
            source.Message ?? "Leave access was denied.");
    }
}
