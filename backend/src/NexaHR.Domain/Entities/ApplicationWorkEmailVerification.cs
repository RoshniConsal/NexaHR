namespace NexaHR.Domain.Entities;

/// <summary>
/// API-111 and API-112.
/// Work email verification before employee activation.
/// Bound to the exact application and accepted offer version.
/// </summary>
public sealed class ApplicationWorkEmailVerification
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid ApplicationId { get; set; }

    public Guid OfferVersionId { get; set; }

    public string ProposedEmail { get; set; } = string.Empty;

    public string NormalizedProposedEmail { get; set; } =
        string.Empty;

    public string TokenHash { get; set; } = string.Empty;

    public Guid RequestedByUserId { get; set; }

    public DateTime CreatedAtUtc { get; set; } =
        DateTime.UtcNow;

    public DateTime ExpiresAtUtc { get; set; }

    public DateTime? ConfirmedAtUtc { get; set; }

    public DateTime? RevokedAtUtc { get; set; }

    public DateTime? ConsumedAtUtc { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
