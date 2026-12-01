namespace NexaHR.Domain.Entities;

public sealed class LeaveBalanceLedger
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid LeaveEntitlementId { get; set; }

    public LeaveEntitlement LeaveEntitlement
        { get; set; } = null!;

    public Guid? LeaveRequestId { get; set; }

    public LeaveRequest? LeaveRequest { get; set; }

    public Guid? LeaveDecisionId { get; set; }

    public LeaveDecision? LeaveDecision { get; set; }

    public Guid? LeaveCancellationDecisionId { get; set; }

    public LeaveCancellationDecision?
        LeaveCancellationDecision { get; set; }

    public string EntryType { get; set; } = string.Empty;

    public int DaysDelta { get; set; }

    public int BalanceBeforeDays { get; set; }

    public int BalanceAfterDays { get; set; }

    public string Reason { get; set; } = string.Empty;

    public Guid CreatedByUserId { get; set; }

    public DateTime CreatedAtUtc { get; set; }
        = DateTime.UtcNow;

    public string? IdempotencyKey { get; set; }
}
