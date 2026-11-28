namespace NexaHR.Domain.Entities;

public sealed class InterviewFeedback
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid InterviewRoundId { get; set; }

    public int Version { get; set; }

    public string Recommendation { get; set; } =
        string.Empty;

    public string Summary { get; set; } = string.Empty;

    public Guid ReviewerUserId { get; set; }

    public DateTime CreatedAtUtc { get; set; }
}
