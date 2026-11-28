namespace NexaHR.Domain.Entities;

public class OfferResponse
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid OfferVersionId { get; set; }

    public Guid CandidateUserId { get; set; }

    public string Decision { get; set; } = string.Empty;

    public bool AcknowledgedTerms { get; set; }

    public DateTime AcknowledgedAtUtc { get; set; }

    public DateTime RespondedAtUtc { get; set; }
}
