namespace NexaHR.Domain.Entities;

public sealed class InterviewScheduleHistory
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid InterviewRoundId { get; set; }

    public int Sequence { get; set; }

    public string Action { get; set; } = string.Empty;

    public DateTime? PreviousStartsAtUtc { get; set; }

    public DateTime? PreviousEndsAtUtc { get; set; }

    public string? PreviousMode { get; set; }

    public string? PreviousLocation { get; set; }

    public DateTime? NewStartsAtUtc { get; set; }

    public DateTime? NewEndsAtUtc { get; set; }

    public string? NewMode { get; set; }

    public string? NewLocation { get; set; }

    public string? Reason { get; set; }

    public Guid ActorUserId { get; set; }

    public DateTime CreatedAtUtc { get; set; }
}
