using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Onboarding;

public sealed class CompleteOnboardingTaskRequest
{
    [Required]
    [Range(1, int.MaxValue)]
    public int? TaskVersion { get; set; }

    [Required]
    [StringLength(100)]
    public string RowVersion { get; set; } = string.Empty;

    [Required]
    public bool? Completed { get; set; }

    [StringLength(2000)]
    public string? CompletionNote { get; set; }
}
