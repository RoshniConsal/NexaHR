namespace NexaHR.Domain.Entities;

public sealed class InterviewRating
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid InterviewFeedbackId { get; set; }

    public Guid VacancyCriterionId { get; set; }

    public string CriterionLabel { get; set; } =
        string.Empty;

    public int Rating { get; set; }

    public string EvidenceComment { get; set; } =
        string.Empty;
}
