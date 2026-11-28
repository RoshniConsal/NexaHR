namespace NexaHR.Application.DTOs.Activation;

public sealed class ApplicationWorkEmailVerificationResponse
{
    public Guid VerificationId { get; init; }

    public Guid ApplicationId { get; init; }

    public Guid OfferVersionId { get; init; }

    public string Status { get; init; } = string.Empty;

    public DateTime CreatedAtUtc { get; init; }

    public DateTime ExpiresAtUtc { get; init; }

    public DateTime? ConfirmedAtUtc { get; init; }
}
