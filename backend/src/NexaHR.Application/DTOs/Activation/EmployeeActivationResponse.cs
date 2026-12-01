namespace NexaHR.Application.DTOs.Activation;

public sealed class EmployeeActivationResponse
{
    public Guid ActivationId { get; init; }

    public Guid ApplicationId { get; init; }

    public Guid OfferVersionId { get; init; }

    public Guid EmployeeId { get; init; }

    public Guid UserId { get; init; }

    public string EmployeeNumber { get; init; } =
        string.Empty;

    public string ApplicationStage { get; init; } =
        string.Empty;

    public string Role { get; init; } =
        string.Empty;

    public DateOnly JoiningDate { get; init; }

    public DateTime ActivatedAtUtc { get; init; }

    public int AllocatedOpeningNumber { get; init; }

    public int OnboardingTaskCount { get; init; }

    public bool IsReplay { get; init; }
}
