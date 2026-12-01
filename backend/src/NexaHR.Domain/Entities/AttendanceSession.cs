namespace NexaHR.Domain.Entities;

public sealed class AttendanceSession
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid EmployeeId { get; set; }

    public Employee Employee { get; set; } = null!;

    public DateOnly BusinessDate { get; set; }

    public DateTime ClockInAtUtc { get; set; }

    public DateTime? ClockOutAtUtc { get; set; }

    public string Location { get; set; } = string.Empty;

    public Guid CalendarPolicyVersionId { get; set; }

    public CalendarPolicyVersion CalendarPolicyVersion
        { get; set; } = null!;

    public bool IsWorkingDay { get; set; }

    public bool IsLate { get; set; }

    public bool IsAttendanceOnApprovedLeave { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public Guid CreatedByUserId { get; set; }

    public DateTime? UpdatedAtUtc { get; set; }

    public Guid? UpdatedByUserId { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
