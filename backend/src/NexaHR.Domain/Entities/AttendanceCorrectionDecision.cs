namespace NexaHR.Domain.Entities;

public sealed class AttendanceCorrectionDecision
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid AttendanceCorrectionRequestId
        { get; set; }

    public AttendanceCorrectionRequest
        AttendanceCorrectionRequest
        { get; set; } = null!;

    public string Decision { get; set; }
        = string.Empty;

    public string? Comment { get; set; }

    public Guid DecidedByUserId { get; set; }

    public string DecidedByRole { get; set; }
        = string.Empty;

    public DateTime DecidedAtUtc { get; set; }
        = DateTime.UtcNow;

    public Guid OriginalSnapshotId { get; set; }

    public AttendanceCorrectionSnapshot
        OriginalSnapshot { get; set; } = null!;

    public Guid ProposedSnapshotId { get; set; }

    public AttendanceCorrectionSnapshot
        ProposedSnapshot { get; set; } = null!;

    public Guid? AppliedSnapshotId { get; set; }

    public AttendanceCorrectionSnapshot?
        AppliedSnapshot { get; set; }

    public Guid? AppliedAttendanceSessionId
        { get; set; }

    public AttendanceSession?
        AppliedAttendanceSession { get; set; }

    public byte[] RequestRowVersionSnapshot
        { get; set; } = [];

    public string? IdempotencyKey { get; set; }
}
