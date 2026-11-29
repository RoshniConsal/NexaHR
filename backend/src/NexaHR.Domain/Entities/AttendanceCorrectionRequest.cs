using NexaHR.Domain.Constants;

namespace NexaHR.Domain.Entities;

public sealed class AttendanceCorrectionRequest
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid EmployeeId { get; set; }

    public Employee Employee { get; set; } = null!;

    public Guid? AttendanceSessionId { get; set; }

    public AttendanceSession? AttendanceSession
        { get; set; }

    public DateOnly BusinessDate { get; set; }

    public string Reason { get; set; } = string.Empty;

    public string Status { get; set; }
        = AttendanceCorrectionStatuses.Pending;

    public string RequesterRole { get; set; }
        = string.Empty;

    public string RequiredApproverRole { get; set; }
        = string.Empty;

    public bool OriginalRecordExists { get; set; }

    public byte[]? OriginalAttendanceRowVersion
        { get; set; }

    public bool RequiresRevalidation { get; set; }

    public DateTime CreatedAtUtc { get; set; }
        = DateTime.UtcNow;

    public Guid CreatedByUserId { get; set; }

    public DateTime? UpdatedAtUtc { get; set; }

    public Guid? UpdatedByUserId { get; set; }

    public byte[] RowVersion { get; set; } = [];

    public ICollection<AttendanceCorrectionSnapshot>
        Snapshots { get; set; }
        = new List<AttendanceCorrectionSnapshot>();
}
