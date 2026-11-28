namespace NexaHR.Domain.Entities;

public class OfferLifecycleEvent
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid OfferVersionId { get; set; }

    public int Sequence { get; set; }

    public string Action { get; set; } = string.Empty;

    public string? PreviousStatus { get; set; }

    public string NewStatus { get; set; } = string.Empty;

    public Guid? ActorUserId { get; set; }

    public string ActorRole { get; set; } = string.Empty;

    public string? Reason { get; set; }

    public DateTime CreatedAtUtc { get; set; }
}
