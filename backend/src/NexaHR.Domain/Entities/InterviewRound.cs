using NexaHR.Domain.Constants;

namespace NexaHR.Domain.Entities;

public sealed class InterviewRound
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid ApplicationId { get; set; }

    public int RoundNumber { get; set; }

    public string Label { get; set; } = string.Empty;

    public DateTime StartsAtUtc { get; set; }

    public DateTime EndsAtUtc { get; set; }

    public string Mode { get; set; } = string.Empty;

    public string Location { get; set; } = string.Empty;

    public string? Interviewers { get; set; }

    public string Status { get; set; } =
        InterviewStatuses.Scheduled;

    public int CurrentFeedbackVersion { get; set; }

    public Guid CreatedByUserId { get; set; }

    public DateTime CreatedAtUtc { get; set; }

    public Guid? UpdatedByUserId { get; set; }

    public DateTime? UpdatedAtUtc { get; set; }

    public Guid? CompletedByUserId { get; set; }

    public DateTime? CompletedAtUtc { get; set; }

    public Guid? CancelledByUserId { get; set; }

    public DateTime? CancelledAtUtc { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
