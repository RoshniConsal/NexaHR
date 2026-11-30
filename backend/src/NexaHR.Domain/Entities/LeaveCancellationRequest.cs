using NexaHR.Domain.Constants;

namespace NexaHR.Domain.Entities;

public sealed class LeaveCancellationRequest
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid LeaveRequestId { get; set; }

    public LeaveRequest LeaveRequest { get; set; } = null!;

    public string Reason { get; set; } = string.Empty;

    public string Status { get; set; }
        = LeaveCancellationStatuses.Pending;

    public string RequesterRole { get; set; }
        = string.Empty;

    public string RequiredApproverRole { get; set; }
        = string.Empty;

    public byte[] LeaveRequestRowVersionSnapshot
        { get; set; } = [];

    public DateTime CreatedAtUtc { get; set; }
        = DateTime.UtcNow;

    public Guid CreatedByUserId { get; set; }

    public DateTime? UpdatedAtUtc { get; set; }

    public Guid? UpdatedByUserId { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
