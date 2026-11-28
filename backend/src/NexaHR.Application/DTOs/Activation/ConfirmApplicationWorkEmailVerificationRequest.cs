using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Activation;

public sealed class ConfirmApplicationWorkEmailVerificationRequest
{
    [Required]
    [StringLength(64, MinimumLength = 64)]
    public string Token { get; init; } = string.Empty;
}
