using NexaHR.Domain.Constants;

namespace NexaHR.Domain.Entities;

public sealed class LeaveRequest
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid EmployeeId { get; set; }

    public Employee Employee { get; set; } = null!;

    public Guid LeaveTypeId { get; set; }

    public LeaveType LeaveType { get; set; } = null!;

    public Guid? LeaveEntitlementId { get; set; }

    public LeaveEntitlement? LeaveEntitlement { get; set; }

    public int LeaveYear { get; set; }

    public DateOnly StartDate { get; set; }

    public DateOnly EndDate { get; set; }

    public int RequestedDays { get; set; }

    public bool IsPaidSnapshot { get; set; }

    public string LeaveTypeNameSnapshot { get; set; }
        = string.Empty;

    public string? Reason { get; set; }

    public string Status { get; set; }
        = LeaveStatuses.Pending;

    public string RequesterRole { get; set; }
        = string.Empty;

    public string RequiredApproverRole { get; set; }
        = string.Empty;

    public bool RequiresRevalidation { get; set; }

    public DateTime CreatedAtUtc { get; set; }
        = DateTime.UtcNow;

    public Guid CreatedByUserId { get; set; }

    public DateTime? UpdatedAtUtc { get; set; }

    public Guid? UpdatedByUserId { get; set; }

    public DateTime? CancelledAtUtc { get; set; }

    public Guid? CancelledByUserId { get; set; }

    public byte[] RowVersion { get; set; } = [];

    public ICollection<LeaveCalculationSnapshot>
        CalculationSnapshots { get; set; }
        = new List<LeaveCalculationSnapshot>();
}
