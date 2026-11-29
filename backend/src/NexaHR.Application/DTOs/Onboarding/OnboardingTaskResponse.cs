namespace NexaHR.Application.DTOs.Onboarding;

public sealed class OnboardingTaskResponse
{
    public Guid TaskId { get; init; }

    public Guid EmployeeId { get; init; }

    public Guid ActivationId { get; init; }

    public string TaskKey { get; init; } = string.Empty;

    public int TaskVersion { get; init; }

    public string TaskType { get; init; } = string.Empty;

    public string Title { get; init; } = string.Empty;

    public string Description { get; init; } = string.Empty;

    public string OwnerRole { get; init; } = string.Empty;

    public Guid? AssignedUserId { get; init; }

    public DateOnly DueDate { get; init; }

    public string Status { get; init; } = string.Empty;

    public DateTime CreatedAtUtc { get; init; }

    public Guid? CompletedByUserId { get; init; }

    public DateTime? CompletedAtUtc { get; init; }

    public string? CompletionNote { get; init; }

    public Guid? PolicyId { get; init; }

    public Guid? PolicyVersionId { get; init; }

    public int? PolicyVersion { get; init; }

    public Guid? PolicyAcknowledgementId { get; init; }

    public DateTime? PolicyAcknowledgedAtUtc { get; init; }

    public string? PolicyVersionUrl { get; init; }

    public string? PolicyAcknowledgementUrl { get; init; }

    public bool CanComplete { get; init; }

    public bool CanAcknowledgePolicy { get; init; }

    public string RowVersion { get; init; } = string.Empty;
}
