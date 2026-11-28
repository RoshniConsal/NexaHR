using NexaHR.Domain.Constants;

namespace NexaHR.Domain.Entities;

/// <summary>
/// Versioned onboarding checklist item.
/// Created during activation and completed by its
/// authorized owner through the onboarding module.
/// </summary>
public sealed class OnboardingTask
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid EmployeeId { get; set; }

    public Guid ActivationId { get; set; }

    public string TaskKey { get; set; } = string.Empty;

    public int TaskVersion { get; set; } = 1;

    public string TaskType { get; set; } = string.Empty;

    public string Title { get; set; } = string.Empty;

    public string Description { get; set; } = string.Empty;

    public string OwnerRole { get; set; } =
        OnboardingTaskOwners.Employee;

    public Guid? AssignedUserId { get; set; }

    public Guid? PolicyVersionId { get; set; }

    public Guid? PolicyAcknowledgementId { get; set; }

    public DateOnly DueDate { get; set; }

    public string Status { get; set; } =
        OnboardingTaskStatuses.Pending;

    public Guid CreatedByUserId { get; set; }

    public DateTime CreatedAtUtc { get; set; } =
        DateTime.UtcNow;

    public Guid? CompletedByUserId { get; set; }

    public DateTime? CompletedAtUtc { get; set; }

    public string? CompletionNote { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
