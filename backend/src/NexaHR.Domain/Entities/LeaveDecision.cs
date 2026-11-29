namespace NexaHR.Domain.Entities;

public sealed class LeaveDecision
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid LeaveRequestId { get; set; }

    public LeaveRequest LeaveRequest { get; set; } = null!;

    public Guid LeaveCalculationSnapshotId { get; set; }

    public LeaveCalculationSnapshot LeaveCalculationSnapshot
        { get; set; } = null!;

    public string Decision { get; set; } = string.Empty;

    public string? Comment { get; set; }

    public Guid DecidedByUserId { get; set; }

    public string DecidedByRole { get; set; }
        = string.Empty;

    public DateTime DecidedAtUtc { get; set; }
        = DateTime.UtcNow;

    public int? PreviousBalanceDays { get; set; }

    public int? ResultingBalanceDays { get; set; }

    public byte[] RequestRowVersionSnapshot { get; set; }
        = [];

    public string? IdempotencyKey { get; set; }
}
