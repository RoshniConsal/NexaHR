using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Leave;

public sealed partial class LeaveEntitlementService
{
    // API-041
    public Task<LeaveServiceResult<
        LeaveEntitlementChangeResponse>>
        AdjustBalanceAsync(
            Guid actorUserId,
            Guid employeeId,
            int year,
            Guid leaveTypeId,
            AdjustLeaveEntitlementRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            LeaveEntitlementChangeResponse>(
            async ct =>
            {
                var authorization =
                    await _access.AuthorizeWriteAsync(
                        actorUserId,
                        ct);

                if (!authorization.IsSuccess)
                {
                    return FailAdjustment(
                        authorization.Status,
                        authorization.ErrorCode!,
                        authorization.Message!);
                }

                if (request is null ||
                    !LeaveEntitlementValidation
                        .IsValidIdentity(employeeId) ||
                    !LeaveEntitlementValidation
                        .IsValidIdentity(leaveTypeId) ||
                    !LeaveEntitlementValidation
                        .IsValidYear(year) ||
                    !LeaveEntitlementValidation
                        .IsValidAdjustment(
                            request.DaysDelta) ||
                    !LeaveEntitlementValidation
                        .TryNormalizeReason(
                            request.Reason,
                            out var reason) ||
                    !LeaveEntitlementValidation
                        .TryDecodeRowVersion(
                            request.RowVersion,
                            out var suppliedRowVersion))
                {
                    return FailAdjustment(
                        LeaveResultStatus.ValidationError,
                        "INVALID_BALANCE_ADJUSTMENT",
                        "Valid employee, leave type, year, non-zero adjustment, reason and row version are required.");
                }

                var employee =
                    await _db.Employees
                        .AsNoTracking()
                        .SingleOrDefaultAsync(
                            x => x.Id == employeeId,
                            ct);

                if (employee is null)
                {
                    return FailAdjustment(
                        LeaveResultStatus.NotFound,
                        "EMPLOYEE_NOT_FOUND",
                        "The employee was not found.");
                }

                if (!employee.IsActive)
                {
                    return FailAdjustment(
                        LeaveResultStatus.Conflict,
                        "EMPLOYEE_INACTIVE",
                        "Balance adjustment requires an active employee.");
                }

                if (year < employee.JoiningDate.Year)
                {
                    return FailAdjustment(
                        LeaveResultStatus.ValidationError,
                        "LEAVE_YEAR_BEFORE_EMPLOYMENT",
                        "Leave adjustment cannot precede the employee joining year.");
                }

                var leaveType =
                    await _db.LeaveTypes
                        .AsNoTracking()
                        .SingleOrDefaultAsync(
                            x => x.Id == leaveTypeId,
                            ct);

                if (leaveType is null)
                {
                    return FailAdjustment(
                        LeaveResultStatus.NotFound,
                        "LEAVE_TYPE_NOT_FOUND",
                        "The leave type was not found.");
                }

                if (!leaveType.IsActive)
                {
                    return FailAdjustment(
                        LeaveResultStatus.Conflict,
                        "LEAVE_TYPE_ARCHIVED",
                        "Manual balance adjustment requires an active leave type.");
                }

                if (!leaveType.IsPaid)
                {
                    return FailAdjustment(
                        LeaveResultStatus.ValidationError,
                        "UNPAID_LEAVE_ENTITLEMENT_NOT_ALLOWED",
                        "Unpaid leave does not have a paid leave balance.");
                }

                var latestPolicy =
                    await _db.LeaveTypePolicyVersions
                        .AsNoTracking()
                        .Where(x =>
                            x.LeaveTypeId == leaveTypeId)
                        .OrderByDescending(x =>
                            x.VersionNumber)
                        .FirstOrDefaultAsync(ct);

                if (latestPolicy is null ||
                    !LeaveTypeResponseMapper.IsConsistent(
                        leaveType,
                        latestPolicy))
                {
                    return FailAdjustment(
                        LeaveResultStatus.Conflict,
                        "LEAVE_TYPE_POLICY_INCONSISTENT",
                        "Leave type policy history requires review.");
                }

                var entitlement =
                    await _db.LeaveEntitlements
                        .SingleOrDefaultAsync(
                            x =>
                                x.EmployeeId == employeeId &&
                                x.LeaveTypeId == leaveTypeId &&
                                x.LeaveYear == year,
                            ct);

                if (entitlement is null)
                {
                    return FailAdjustment(
                        LeaveResultStatus.NotFound,
                        "LEAVE_ENTITLEMENT_NOT_FOUND",
                        "An explicit opening allowance is required before adjustment.");
                }

                if (!LeaveEntitlementValidation
                    .MatchesRowVersion(
                        entitlement.RowVersion,
                        suppliedRowVersion))
                {
                    return FailAdjustment(
                        LeaveResultStatus.Conflict,
                        "LEAVE_ENTITLEMENT_VERSION_CONFLICT",
                        "The leave balance has changed. Refresh and retry.");
                }

                var openingEntries =
                    await _db.LeaveBalanceLedger
                        .AsNoTracking()
                        .Where(x =>
                            x.LeaveEntitlementId ==
                                entitlement.Id &&
                            x.EntryType ==
                                LeaveLedgerEntryTypes.Opening)
                        .Take(2)
                        .ToListAsync(ct);

                if (openingEntries.Count != 1 ||
                    openingEntries[0].BalanceBeforeDays != 0 ||
                    openingEntries[0].DaysDelta !=
                        entitlement.OpeningAllowanceDays ||
                    openingEntries[0].BalanceAfterDays !=
                        entitlement.OpeningAllowanceDays)
                {
                    return FailAdjustment(
                        LeaveResultStatus.Conflict,
                        "LEAVE_OPENING_HISTORY_INCONSISTENT",
                        "Opening allowance history requires review.");
                }

                var previousBalance =
                    entitlement.RemainingDays;

                var daysDelta =
                    request.DaysDelta!.Value;

                if (!LeaveEntitlementValidation
                    .TryCalculateAdjustedBalance(
                        previousBalance,
                        daysDelta,
                        out var resultingBalance))
                {
                    return FailAdjustment(
                        LeaveResultStatus.ValidationError,
                        "INVALID_RESULTING_LEAVE_BALANCE",
                        "Adjustment would produce a negative or unsupported leave balance.");
                }

                var now = DateTime.UtcNow;

                // Preserve the original opening allowance.
                // Only the remaining balance is adjusted.

                entitlement.RemainingDays =
                    resultingBalance;

                entitlement.UpdatedAtUtc = now;

                entitlement.UpdatedByUserId =
                    actorUserId;

                var ledger = new LeaveBalanceLedger
                {
                    Id = Guid.NewGuid(),
                    LeaveEntitlementId = entitlement.Id,
                    EntryType =
                        LeaveLedgerEntryTypes.Adjustment,
                    DaysDelta = daysDelta,
                    BalanceBeforeDays = previousBalance,
                    BalanceAfterDays = resultingBalance,
                    Reason = reason,
                    CreatedAtUtc = now,
                    CreatedByUserId = actorUserId
                };

                _db.LeaveBalanceLedger.Add(ledger);

                _auditEvents.StageAdjustment(
                    actorUserId,
                    entitlement,
                    ledger);

                // Balance, ledger and audit are persisted
                // atomically by the transaction executor.

                await _db.SaveChangesAsync(ct);

                return LeaveServiceResult<
                    LeaveEntitlementChangeResponse>.Ok(
                        LeaveEntitlementResponseMapper.ToChange(
                            entitlement,
                            leaveType,
                            ledger));
            },
            cancellationToken);
    }

    private static LeaveServiceResult<
        LeaveEntitlementChangeResponse> FailAdjustment(
            LeaveResultStatus status,
            string code,
            string message)
    {
        return LeaveServiceResult<
            LeaveEntitlementChangeResponse>.Fail(
                status,
                code,
                message);
    }
}
