using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Activation;

public sealed class RequestApplicationWorkEmailVerificationRequest
{
    [Required]
    [EmailAddress]
    [StringLength(256)]
    public string WorkEmail { get; init; } = string.Empty;

    [Required]
    public Guid? OfferVersionId { get; init; }

    [Required]
    [StringLength(100)]
    public string ApplicationRowVersion { get; init; } =
        string.Empty;
}
