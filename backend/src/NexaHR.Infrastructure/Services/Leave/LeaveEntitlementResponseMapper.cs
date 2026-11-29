using NexaHR.Application.DTOs.Leave;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Leave;

internal static class LeaveEntitlementResponseMapper
{
    public static LeaveEntitlementResponse ToEntitlement(
        LeaveEntitlement entitlement,
        LeaveType leaveType)
    {
        ArgumentNullException.ThrowIfNull(entitlement);
        ArgumentNullException.ThrowIfNull(leaveType);

        if (entitlement.LeaveTypeId != leaveType.Id ||
            entitlement.RowVersion.Length != 8 ||
            entitlement.OpeningAllowanceDays < 0 ||
            entitlement.RemainingDays < 0)
        {
            throw new InvalidOperationException(
                "Invalid leave entitlement state.");
        }

        return new LeaveEntitlementResponse(
            entitlement.Id,
            entitlement.EmployeeId,
            entitlement.LeaveTypeId,
            leaveType.Name,
            leaveType.IsActive,
            entitlement.LeaveYear,
            entitlement.OpeningAllowanceDays,
            entitlement.RemainingDays,
            entitlement.CreatedAtUtc,
            entitlement.UpdatedAtUtc,
            Convert.ToBase64String(
                entitlement.RowVersion));
    }

    public static LeaveLedgerEntryResponse ToLedgerEntry(
        LeaveBalanceLedger entry,
        LeaveEntitlement entitlement)
    {
        ArgumentNullException.ThrowIfNull(entry);
        ArgumentNullException.ThrowIfNull(entitlement);

        if (entry.LeaveEntitlementId != entitlement.Id ||
            entry.BalanceBeforeDays < 0 ||
            entry.BalanceAfterDays < 0 ||
            (long)entry.BalanceBeforeDays +
                entry.DaysDelta != entry.BalanceAfterDays)
        {
            throw new InvalidOperationException(
                "Invalid leave ledger state.");
        }

        return new LeaveLedgerEntryResponse(
            entry.Id,
            entry.LeaveEntitlementId,
            entitlement.EmployeeId,
            entitlement.LeaveTypeId,
            entitlement.LeaveYear,
            entry.EntryType,
            entry.DaysDelta,
            entry.BalanceBeforeDays,
            entry.BalanceAfterDays,
            entry.Reason,
            entry.LeaveRequestId,
            entry.LeaveDecisionId,
            entry.LeaveCancellationDecisionId,
            entry.CreatedByUserId,
            entry.CreatedAtUtc);
    }

    public static LeaveBalanceItemResponse ToBalanceItem(
        LeaveType leaveType,
        LeaveEntitlement? entitlement)
    {
        ArgumentNullException.ThrowIfNull(leaveType);

        if (entitlement is not null)
        {
            _ = ToEntitlement(entitlement, leaveType);
        }

        return new LeaveBalanceItemResponse(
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
                    entitlement.RowVersion));
    }

    public static LeaveEntitlementChangeResponse ToChange(
        LeaveEntitlement entitlement,
        LeaveType leaveType,
        LeaveBalanceLedger ledgerEntry)
    {
        return new LeaveEntitlementChangeResponse(
            ToEntitlement(entitlement, leaveType),
            ToLedgerEntry(ledgerEntry, entitlement));
    }
}
