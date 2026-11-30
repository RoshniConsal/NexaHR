using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Leave;

public sealed partial class LeaveEntitlementService
{
    // API-039
    public Task<LeaveServiceResult<
        IReadOnlyList<LeaveEntitlementResponse>>>
        GetEntitlementsAsync(
            Guid actorUserId,
            LeaveEntitlementQuery query,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            IReadOnlyList<LeaveEntitlementResponse>>(
            async ct =>
            {
                if (query is null)
                {
                    return LeaveServiceResult<
                        IReadOnlyList<LeaveEntitlementResponse>>
                        .Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_ENTITLEMENT_QUERY",
                            "A valid entitlement query is required.");
                }

                var authorization =
                    await _access.ResolveReadScopeAsync(
                        actorUserId,
                        query.EmployeeId,
                        query.LeaveTypeId,
                        query.Year,
                        query.ApprovalRequestId,
                        query.CancellationRequestId,
                        ct);

                if (!authorization.IsSuccess)
                {
                    return LeaveServiceResult<
                        IReadOnlyList<LeaveEntitlementResponse>>
                        .Fail(
                            authorization.Status,
                            authorization.ErrorCode!,
                            authorization.Message!);
                }

                var scope = authorization.Data!;

                if (scope.EmployeeId.HasValue)
                {
                    var employeeExists =
                        await _db.Employees
                            .AsNoTracking()
                            .AnyAsync(
                                x => x.Id ==
                                    scope.EmployeeId.Value,
                                ct);

                    if (!employeeExists)
                    {
                        return LeaveServiceResult<
                            IReadOnlyList<LeaveEntitlementResponse>>
                            .Fail(
                                LeaveResultStatus.NotFound,
                                "EMPLOYEE_NOT_FOUND",
                                "The employee was not found.");
                    }
                }

                if (scope.LeaveTypeId.HasValue)
                {
                    var leaveTypeExists =
                        await _db.LeaveTypes
                            .AsNoTracking()
                            .AnyAsync(
                                x => x.Id ==
                                    scope.LeaveTypeId.Value,
                                ct);

                    if (!leaveTypeExists)
                    {
                        return LeaveServiceResult<
                            IReadOnlyList<LeaveEntitlementResponse>>
                            .Fail(
                                LeaveResultStatus.NotFound,
                                "LEAVE_TYPE_NOT_FOUND",
                                "The leave type was not found.");
                    }
                }

                IQueryable<LeaveEntitlement> entitlements =
                    _db.LeaveEntitlements
                        .AsNoTracking()
                        .Where(x =>
                            x.LeaveYear == scope.Year);

                if (scope.EmployeeId.HasValue)
                {
                    entitlements = entitlements.Where(
                        x => x.EmployeeId ==
                            scope.EmployeeId.Value);
                }

                if (scope.LeaveTypeId.HasValue)
                {
                    entitlements = entitlements.Where(
                        x => x.LeaveTypeId ==
                            scope.LeaveTypeId.Value);
                }

                var rows =
                    await entitlements
                        .Include(x => x.LeaveType)
                        .OrderBy(x => x.EmployeeId)
                        .ThenBy(x => x.LeaveType.Name)
                        .ThenBy(x => x.Id)
                        .ToListAsync(ct);

                IReadOnlyList<LeaveEntitlementResponse>
                    response = rows.Select(x =>
                        new LeaveEntitlementResponse(
                            x.Id,
                            x.EmployeeId,
                            x.LeaveTypeId,
                            x.LeaveType.Name,
                            x.LeaveType.IsActive,
                            x.LeaveYear,
                            x.OpeningAllowanceDays,
                            x.RemainingDays,
                            x.CreatedAtUtc,
                            x.UpdatedAtUtc,
                            Convert.ToBase64String(
                                x.RowVersion)))
                        .ToArray();

                return LeaveServiceResult<
                    IReadOnlyList<LeaveEntitlementResponse>>
                    .Ok(response);
            },
            cancellationToken);
    }
}
