using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Leave;

public sealed partial class LeaveEntitlementService
{
    // API-043
    public Task<LeaveServiceResult<
        LeaveLedgerPageResponse>>
        GetEmployeeLedgerAsync(
            Guid actorUserId,
            Guid employeeId,
            LeaveLedgerQuery query,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            LeaveLedgerPageResponse>(
            async ct =>
            {
                if (query is null ||
                    !LeaveEntitlementValidation
                        .IsValidIdentity(employeeId) ||
                    query.Page < 1 ||
                    query.PageSize < 1 ||
                    query.PageSize > 100)
                {
                    return LeaveServiceResult<
                        LeaveLedgerPageResponse>
                        .Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_LEAVE_LEDGER_QUERY",
                            "Valid employee and pagination values are required.");
                }

                var offset =
                    ((long)query.Page - 1) *
                    query.PageSize;

                if (offset > int.MaxValue)
                {
                    return LeaveServiceResult<
                        LeaveLedgerPageResponse>
                        .Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_LEDGER_PAGE",
                            "The requested page exceeds the supported range.");
                }

                var authorization =
                    await _access.ResolveReadScopeAsync(
                        actorUserId,
                        employeeId,
                        query.LeaveTypeId,
                        query.Year,
                        query.ApprovalRequestId,
                        query.CancellationRequestId,
                        ct);

                if (!authorization.IsSuccess)
                {
                    return LeaveServiceResult<
                        LeaveLedgerPageResponse>
                        .Fail(
                            authorization.Status,
                            authorization.ErrorCode!,
                            authorization.Message!);
                }

                var scope = authorization.Data!;

                // Only HR receives internal ledger metadata.
                var includeInternalMetadata =
                    scope.Role == AppRoles.HRManager;

                if (scope.EmployeeId != employeeId)
                {
                    return LeaveServiceResult<
                        LeaveLedgerPageResponse>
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
                        LeaveLedgerPageResponse>
                        .Fail(
                            LeaveResultStatus.NotFound,
                            "EMPLOYEE_NOT_FOUND",
                            "The employee was not found.");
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
                            LeaveLedgerPageResponse>
                            .Fail(
                                LeaveResultStatus.NotFound,
                                "LEAVE_TYPE_NOT_FOUND",
                                "The leave type was not found.");
                    }
                }

                var entitlements =
                    _db.LeaveEntitlements
                        .AsNoTracking()
                        .Where(x =>
                            x.EmployeeId == employeeId &&
                            x.LeaveYear == scope.Year);

                if (scope.LeaveTypeId.HasValue)
                {
                    entitlements = entitlements.Where(
                        x => x.LeaveTypeId ==
                            scope.LeaveTypeId.Value);
                }

                // Join only the entitlements permitted
                // by the resolved authorization scope.

                var ledgerQuery =
                    from ledger in
                        _db.LeaveBalanceLedger.AsNoTracking()
                    join entitlement in entitlements
                        on ledger.LeaveEntitlementId
                        equals entitlement.Id
                    select new
                    {
                        Ledger = ledger,
                        Entitlement = entitlement
                    };

                var totalCount =
                    await ledgerQuery.CountAsync(ct);

                var rows =
                    await ledgerQuery
                        .OrderByDescending(x =>
                            x.Ledger.CreatedAtUtc)
                        .ThenByDescending(x =>
                            x.Ledger.Id)
                        .Skip((int)offset)
                        .Take(query.PageSize)
                        .ToListAsync(ct);

                IReadOnlyList<LeaveLedgerEntryResponse>
                    entries = rows.Select(x =>
                        new LeaveLedgerEntryResponse(
                            x.Ledger.Id,
                            x.Ledger.LeaveEntitlementId,
                            x.Entitlement.EmployeeId,
                            x.Entitlement.LeaveTypeId,
                            x.Entitlement.LeaveYear,
                            x.Ledger.EntryType,
                            x.Ledger.DaysDelta,
                            x.Ledger.BalanceBeforeDays,
                            x.Ledger.BalanceAfterDays,
                            includeInternalMetadata
                                ? x.Ledger.Reason
                                : null,
                            includeInternalMetadata
                                ? x.Ledger.LeaveRequestId
                                : null,
                            includeInternalMetadata
                                ? x.Ledger.LeaveDecisionId
                                : null,
                            includeInternalMetadata
                                ? x.Ledger.LeaveCancellationDecisionId
                                : null,
                            includeInternalMetadata
                                ? x.Ledger.CreatedByUserId
                                : (Guid?)null,
                            x.Ledger.CreatedAtUtc))
                        .ToArray();

                return LeaveServiceResult<
                    LeaveLedgerPageResponse>.Ok(
                        new LeaveLedgerPageResponse(
                            employeeId,
                            scope.Year,
                            scope.LeaveTypeId,
                            query.Page,
                            query.PageSize,
                            totalCount,
                            entries));
            },
            cancellationToken);
    }
}
