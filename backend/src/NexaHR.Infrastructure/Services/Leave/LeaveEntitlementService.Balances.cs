using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Leave;

public sealed partial class LeaveEntitlementService
{
    // API-042
    public Task<LeaveServiceResult<
        EmployeeLeaveBalancesResponse>>
        GetEmployeeBalancesAsync(
            Guid actorUserId,
            Guid employeeId,
            LeaveBalanceQuery query,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            EmployeeLeaveBalancesResponse>(
            async ct =>
            {
                if (query is null ||
                    !LeaveEntitlementValidation
                        .IsValidIdentity(employeeId))
                {
                    return LeaveServiceResult<
                        EmployeeLeaveBalancesResponse>
                        .Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_LEAVE_BALANCE_QUERY",
                            "A valid employee and balance query are required.");
                }

                var authorization =
                    await _access.ResolveReadScopeAsync(
                        actorUserId,
                        employeeId,
                        null,
                        query.Year,
                        query.ApprovalRequestId,
                        query.CancellationRequestId,
                        ct);

                if (!authorization.IsSuccess)
                {
                    return LeaveServiceResult<
                        EmployeeLeaveBalancesResponse>
                        .Fail(
                            authorization.Status,
                            authorization.ErrorCode!,
                            authorization.Message!);
                }

                var scope = authorization.Data!;

                if (scope.EmployeeId != employeeId)
                {
                    return LeaveServiceResult<
                        EmployeeLeaveBalancesResponse>
                        .Fail(
                            LeaveResultStatus.Forbidden,
                            "EMPLOYEE_ACCESS_DENIED",
                            "Access outside the employee scope is denied.");
                }

                var employeeExists =
                    await _db.Employees
                        .AsNoTracking()
                        .AnyAsync(
                            x => x.Id == employeeId,
                            ct);

                if (!employeeExists)
                {
                    return LeaveServiceResult<
                        EmployeeLeaveBalancesResponse>
                        .Fail(
                            LeaveResultStatus.NotFound,
                            "EMPLOYEE_NOT_FOUND",
                            "The employee was not found.");
                }

                IQueryable<LeaveEntitlement>
                    entitlementQuery =
                        _db.LeaveEntitlements
                            .AsNoTracking()
                            .Where(x =>
                                x.EmployeeId == employeeId &&
                                x.LeaveYear == scope.Year);

                if (scope.LeaveTypeId.HasValue)
                {
                    entitlementQuery =
                        entitlementQuery.Where(x =>
                            x.LeaveTypeId ==
                                scope.LeaveTypeId.Value);
                }

                var entitlements =
                    await entitlementQuery
                        .ToListAsync(ct);

                var entitlementByType =
                    entitlements.ToDictionary(
                        x => x.LeaveTypeId);

                var historicalTypeIds =
                    entitlements
                        .Select(x => x.LeaveTypeId)
                        .ToArray();

                IQueryable<LeaveType> typeQuery =
                    _db.LeaveTypes.AsNoTracking();

                if (scope.LeaveTypeId.HasValue)
                {
                    // CEO access is restricted to the
                    // exact approval-context leave type.
                    typeQuery = typeQuery.Where(x =>
                        x.Id == scope.LeaveTypeId.Value);
                }
                else
                {
                    // Include active leave types and
                    // archived types with historical balances.
                    typeQuery = typeQuery.Where(x =>
                        x.IsActive ||
                        historicalTypeIds.Contains(x.Id));
                }

                var leaveTypes =
                    await typeQuery
                        .OrderBy(x => x.Name)
                        .ThenBy(x => x.Id)
                        .ToListAsync(ct);

                var balances =
                    new List<LeaveBalanceItemResponse>();

                foreach (var leaveType in leaveTypes)
                {
                    entitlementByType.TryGetValue(
                        leaveType.Id,
                        out var entitlement);

                    if (entitlement is not null &&
                        (!leaveType.IsPaid ||
                         entitlement.OpeningAllowanceDays < 0 ||
                         entitlement.RemainingDays < 0 ||
                         entitlement.RowVersion.Length != 8))
                    {
                        return LeaveServiceResult<
                            EmployeeLeaveBalancesResponse>
                            .Fail(
                                LeaveResultStatus.Conflict,
                                "LEAVE_BALANCE_INCONSISTENT",
                                "The stored leave balance requires review.");
                    }

                    balances.Add(
                        new LeaveBalanceItemResponse(
                            leaveType.Id,
                            leaveType.Name,
                            leaveType.IsPaid,
                            leaveType.IsActive,
                            entitlement is not null,
                            entitlement?.OpeningAllowanceDays,
                            entitlement?.RemainingDays,
                            entitlement is null
                                ? null
                                : Convert.ToBase64String(
                                    entitlement.RowVersion)));
                }

                return LeaveServiceResult<
                    EmployeeLeaveBalancesResponse>.Ok(
                        new EmployeeLeaveBalancesResponse(
                            employeeId,
                            scope.Year,
                            balances));
            },
            cancellationToken);
    }
}
