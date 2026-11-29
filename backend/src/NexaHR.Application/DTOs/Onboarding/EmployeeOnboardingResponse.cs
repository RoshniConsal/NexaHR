namespace NexaHR.Application.DTOs.Onboarding;

public sealed class EmployeeOnboardingResponse
{
    public Guid EmployeeId { get; init; }

    public string EmployeeNumber { get; init; }
        = string.Empty;

    public string FullName { get; init; }
        = string.Empty;

    public Guid DepartmentId { get; init; }

    public DateOnly JoiningDate { get; init; }

    public OnboardingProgressResponse Progress
        { get; init; } = new();

    public IReadOnlyList<OnboardingTaskResponse> Tasks
        { get; init; } = [];
}
