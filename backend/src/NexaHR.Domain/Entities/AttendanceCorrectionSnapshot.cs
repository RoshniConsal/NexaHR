namespace NexaHR.Domain.Entities;

public static class AttendanceCorrectionSnapshotKinds
{
    public const string Original = "Original";
    public const string Proposed = "Proposed";
    public const string Applied = "Applied";

    public static bool IsValid(string? kind)
    {
        return kind is Original or Proposed or Applied;
    }
}

public sealed class AttendanceCorrectionSnapshot
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid AttendanceCorrectionRequestId
        { get; set; }

    public AttendanceCorrectionRequest
        AttendanceCorrectionRequest
        { get; set; } = null!;

    public string SnapshotKind { get; set; }
        = string.Empty;

    public bool RecordExists { get; set; }

    public DateOnly BusinessDate { get; set; }

    public DateTime? ClockInAtUtc { get; set; }

    public DateTime? ClockOutAtUtc { get; set; }

    public string? Location { get; set; }

    public Guid? CalendarPolicyVersionId
        { get; set; }

    public CalendarPolicyVersion?
        CalendarPolicyVersion { get; set; }

    public bool? IsWorkingDay { get; set; }

    public bool? IsLate { get; set; }

    public bool? IsAttendanceOnApprovedLeave
        { get; set; }

    public byte[]? AttendanceRowVersionSnapshot
        { get; set; }

    public DateTime CreatedAtUtc { get; set; }
        = DateTime.UtcNow;

    public Guid CreatedByUserId { get; set; }
}
