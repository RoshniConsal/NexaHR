namespace NexaHR.Domain.Entities;

public sealed class LeaveCalculationSnapshot
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid LeaveRequestId { get; set; }

    public LeaveRequest LeaveRequest { get; set; } = null!;

    public int RevisionNumber { get; set; }

    public DateOnly StartDate { get; set; }

    public DateOnly EndDate { get; set; }

    public int CalculatedDays { get; set; }

    public Guid LeaveTypePolicyVersionId { get; set; }

    public LeaveTypePolicyVersion LeaveTypePolicyVersion
        { get; set; } = null!;

    public Guid CalendarPolicyVersionId { get; set; }

    public CalendarPolicyVersion CalendarPolicyVersion
        { get; set; } = null!;

    public string CalculationDetailsJson { get; set; }
        = string.Empty;

    public DateTime CreatedAtUtc { get; set; }
        = DateTime.UtcNow;

    public Guid CreatedByUserId { get; set; }
}
