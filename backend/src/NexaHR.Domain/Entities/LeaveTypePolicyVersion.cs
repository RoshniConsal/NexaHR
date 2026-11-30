namespace NexaHR.Domain.Entities;

public sealed class LeaveTypePolicyVersion
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid LeaveTypeId { get; set; }

    public LeaveType LeaveType { get; set; } = null!;

    public int VersionNumber { get; set; }

    public string Name { get; set; } = string.Empty;

    public string NormalizedName { get; set; } = string.Empty;

    public string? Description { get; set; }

    public bool IsPaid { get; set; }

    public bool IsActive { get; set; }

    public string ChangeReason { get; set; } = string.Empty;

    public DateTime CreatedAtUtc { get; set; }
        = DateTime.UtcNow;

    public Guid CreatedByUserId { get; set; }
}
