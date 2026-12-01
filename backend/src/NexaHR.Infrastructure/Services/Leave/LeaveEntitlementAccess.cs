using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Calendar;

namespace NexaHR.Infrastructure.Services.Leave;

internal sealed record LeaveEntitlementAccessScope(
    string Role,
    Guid? EmployeeId,
    Guid? LeaveTypeId,
    int Year);

internal sealed class LeaveEntitlementAccess
{
    private readonly NexaHRDbContext _db;
    private readonly LeaveAuthorization _authorization;

    public LeaveEntitlementAccess(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users)
    {
        _db = db;
        _authorization = new LeaveAuthorization(users);
    }

    private sealed record ApprovalContext(
        Guid EmployeeId,
        Guid OwnerUserId,
        Guid LeaveTypeId,
        int Year);

    public async Task<
        LeaveServiceResult<LeaveEntitlementAccessScope>>
        ResolveReadScopeAsync(
            Guid actorUserId,
            Guid? employeeId,
            Guid? leaveTypeId,
            int? year,
            Guid? approvalRequestId,
            Guid? cancellationRequestId,
            CancellationToken cancellationToken = default)
    {
        var authorization =
            await _authorization.AuthorizeAsync(
                actorUserId,
                new[]
                {
                    AppRoles.HRManager,
                    AppRoles.Employee,
                    AppRoles.CEO
                },
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return LeaveServiceResult<
                LeaveEntitlementAccessScope>.Fail(
                    authorization.Status,
                    authorization.ErrorCode!,
                    authorization.Message!);
        }

        if (employeeId == Guid.Empty ||
            leaveTypeId == Guid.Empty ||
            (year.HasValue &&
             !LeaveEntitlementValidation.IsValidYear(
                 year.Value)) ||
            !LeaveEntitlementValidation.IsValidApprovalContext(
                approvalRequestId,
                cancellationRequestId))
        {
            return LeaveServiceResult<
                LeaveEntitlementAccessScope>.Fail(
                    LeaveResultStatus.ValidationError,
                    "INVALID_ENTITLEMENT_FILTER",
                    "The entitlement filters are invalid.");
        }

        var role = authorization.Data!;
        var today = CalendarBusinessClock.Today;

        if (role != AppRoles.CEO &&
            (approvalRequestId.HasValue ||
             cancellationRequestId.HasValue))
        {
            return LeaveServiceResult<
                LeaveEntitlementAccessScope>.Fail(
                    LeaveResultStatus.ValidationError,
                    "INVALID_APPROVAL_CONTEXT",
                    "Approval context is only supported for CEO access.");
        }

        if (role == AppRoles.HRManager)
        {
            return LeaveServiceResult<
                LeaveEntitlementAccessScope>.Ok(
                    new LeaveEntitlementAccessScope(
                        role,
                        employeeId,
                        leaveTypeId,
                        year ?? today.Year));
        }

        if (role == AppRoles.Employee)
        {
            var ownEmployeeId =
                await _db.Employees
                    .AsNoTracking()
                    .Where(x =>
                        x.UserId == actorUserId &&
                        x.IsActive)
                    .Select(x => (Guid?)x.Id)
                    .SingleOrDefaultAsync(
                        cancellationToken);

            if (!ownEmployeeId.HasValue)
            {
                return Denied(
                    "EMPLOYEE_PROFILE_REQUIRED",
                    "An active employee profile is required.");
            }

            if (employeeId.HasValue &&
                employeeId.Value != ownEmployeeId.Value)
            {
                return Denied(
                    "EMPLOYEE_ACCESS_DENIED",
                    "Access to another employee is denied.");
            }

            return LeaveServiceResult<
                LeaveEntitlementAccessScope>.Ok(
                    new LeaveEntitlementAccessScope(
                        role,
                        ownEmployeeId,
                        leaveTypeId,
                        year ?? today.Year));
        }

        ApprovalContext? context = null;

        if (approvalRequestId.HasValue)
        {
            context =
                await _db.LeaveRequests
                    .AsNoTracking()
                    .Where(x =>
                        x.Id == approvalRequestId.Value &&
                        x.Status == LeaveStatuses.Pending &&
                        x.RequesterRole == AppRoles.HRManager &&
                        x.RequiredApproverRole == AppRoles.CEO &&
                        x.Employee.IsActive &&
                        x.CreatedByUserId == x.Employee.UserId &&
                        x.Employee.UserId != actorUserId)
                    .Select(x => new ApprovalContext(
                        x.EmployeeId,
                        x.Employee.UserId,
                        x.LeaveTypeId,
                        x.LeaveYear))
                    .SingleOrDefaultAsync(
                        cancellationToken);
        }
        else if (cancellationRequestId.HasValue)
        {
            var cancellation =
                await _db.LeaveCancellationRequests
                    .AsNoTracking()
                    .Where(x =>
                        x.Id == cancellationRequestId.Value &&
                        x.Status ==
                            LeaveCancellationStatuses.Pending &&
                        x.RequesterRole == AppRoles.HRManager &&
                        x.RequiredApproverRole == AppRoles.CEO &&
                        x.LeaveRequest.Status ==
                            LeaveStatuses.Approved &&
                        x.LeaveRequest.RequesterRole ==
                            AppRoles.HRManager &&
                        x.LeaveRequest.RequiredApproverRole ==
                            AppRoles.CEO &&
                        x.LeaveRequest.StartDate > today &&
                        x.LeaveRequest.Employee.IsActive &&
                        x.CreatedByUserId ==
                            x.LeaveRequest.Employee.UserId &&
                        x.LeaveRequest.CreatedByUserId ==
                            x.LeaveRequest.Employee.UserId &&
                        x.LeaveRequest.Employee.UserId !=
                            actorUserId)
                    .Select(x => new
                    {
                        x.LeaveRequest.EmployeeId,
                        OwnerUserId =
                            x.LeaveRequest.Employee.UserId,
                        x.LeaveRequest.LeaveTypeId,
                        x.LeaveRequest.LeaveYear,
                        x.LeaveRequestRowVersionSnapshot,
                        CurrentRowVersion =
                            x.LeaveRequest.RowVersion
                    })
                    .SingleOrDefaultAsync(
                        cancellationToken);

            if (cancellation is not null &&
                LeaveEntitlementValidation.MatchesRowVersion(
                    cancellation.CurrentRowVersion,
                    cancellation.LeaveRequestRowVersionSnapshot))
            {
                context = new ApprovalContext(
                    cancellation.EmployeeId,
                    cancellation.OwnerUserId,
                    cancellation.LeaveTypeId,
                    cancellation.LeaveYear);
            }
        }

        if (context is null)
        {
            return Denied(
                "CEO_APPROVAL_CONTEXT_REQUIRED",
                "A permitted pending HR approval context is required.");
        }

        var ownerAuthorization =
            await _authorization.AuthorizeAsync(
                context.OwnerUserId,
                new[] { AppRoles.HRManager },
                cancellationToken);

        if (!ownerAuthorization.IsSuccess)
        {
            return Denied(
                "CEO_APPROVAL_CONTEXT_REQUIRED",
                "A permitted pending HR approval context is required.");
        }

        if ((employeeId.HasValue &&
             employeeId.Value != context.EmployeeId) ||
            (leaveTypeId.HasValue &&
             leaveTypeId.Value != context.LeaveTypeId) ||
            (year.HasValue &&
             year.Value != context.Year))
        {
            return Denied(
                "CEO_APPROVAL_SCOPE_DENIED",
                "Access outside the approval context is denied.");
        }

        return LeaveServiceResult<
            LeaveEntitlementAccessScope>.Ok(
                new LeaveEntitlementAccessScope(
                    role,
                    context.EmployeeId,
                    context.LeaveTypeId,
                    context.Year));
    }

    public Task<LeaveServiceResult<string>>
        AuthorizeWriteAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        return _authorization.AuthorizeAsync(
            actorUserId,
            new[] { AppRoles.HRManager },
            cancellationToken);
    }

    private static LeaveServiceResult<
        LeaveEntitlementAccessScope> Denied(
            string code,
            string message)
    {
        return LeaveServiceResult<
            LeaveEntitlementAccessScope>.Fail(
                LeaveResultStatus.Forbidden,
                code,
                message);
    }
}
