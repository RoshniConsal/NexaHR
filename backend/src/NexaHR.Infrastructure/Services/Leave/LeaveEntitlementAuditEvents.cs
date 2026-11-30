using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Leave;

internal sealed class LeaveEntitlementAuditEvents
{
    private readonly IAuditWriter _audit;

    public LeaveEntitlementAuditEvents(
        IAuditWriter audit)
    {
        _audit = audit;
    }

    internal Guid StageOpening(
        Guid actorUserId,
        LeaveEntitlement entitlement,
        LeaveBalanceLedger ledger)
    {
        ArgumentNullException.ThrowIfNull(entitlement);
        ArgumentNullException.ThrowIfNull(ledger);

        if (ledger.EntryType != LeaveLedgerEntryTypes.Opening ||
            ledger.BalanceBeforeDays != 0 ||
            ledger.DaysDelta < 0 ||
            ledger.DaysDelta != entitlement.OpeningAllowanceDays ||
            ledger.BalanceAfterDays != entitlement.OpeningAllowanceDays ||
            entitlement.CreatedByUserId != actorUserId)
        {
            throw new InvalidOperationException(
                "Invalid opening allowance audit state.");
        }

        return Stage(
            actorUserId,
            entitlement,
            ledger,
            "LeaveEntitlementCreated");
    }

    internal Guid StageAdjustment(
        Guid actorUserId,
        LeaveEntitlement entitlement,
        LeaveBalanceLedger ledger)
    {
        ArgumentNullException.ThrowIfNull(entitlement);
        ArgumentNullException.ThrowIfNull(ledger);

        if (ledger.EntryType != LeaveLedgerEntryTypes.Adjustment ||
            ledger.DaysDelta == 0 ||
            entitlement.UpdatedByUserId != actorUserId)
        {
            throw new InvalidOperationException(
                "Invalid balance adjustment audit state.");
        }

        return Stage(
            actorUserId,
            entitlement,
            ledger,
            "LeaveBalanceAdjusted");
    }

    private Guid Stage(
        Guid actorUserId,
        LeaveEntitlement entitlement,
        LeaveBalanceLedger ledger,
        string action)
    {
        if (actorUserId == Guid.Empty ||
            entitlement.Id == Guid.Empty ||
            ledger.Id == Guid.Empty ||
            ledger.LeaveEntitlementId != entitlement.Id ||
            ledger.CreatedByUserId != actorUserId ||
            ledger.LeaveRequestId.HasValue ||
            ledger.LeaveDecisionId.HasValue ||
            ledger.LeaveCancellationDecisionId.HasValue ||
            ledger.BalanceBeforeDays < 0 ||
            ledger.BalanceAfterDays < 0 ||
            ledger.BalanceAfterDays != entitlement.RemainingDays ||
            (long)ledger.BalanceBeforeDays +
                ledger.DaysDelta != ledger.BalanceAfterDays ||
            !LeaveEntitlementValidation.TryNormalizeReason(
                ledger.Reason,
                out _))
        {
            throw new InvalidOperationException(
                "Invalid leave entitlement audit identity or balance.");
        }

        // The calling service owns authorization,
        // persistence and the database transaction.

        var auditId = _audit.StageEvent(
            new AuditWriteRequest
            {
                ActorUserId = actorUserId,
                ActorRole = AppRoles.HRManager,
                Module = "Leave",
                Action = action,
                EntityType = "LeaveBalanceLedger",
                EntityId = ledger.Id,
                Outcome = "success"
            });

        if (auditId == Guid.Empty)
        {
            throw new InvalidOperationException(
                "Leave entitlement audit staging failed.");
        }

        return auditId;
    }
}
