namespace NexaHR.Application.DTOs.Onboarding;

public sealed class OnboardingCompletionResponse
{
    public OnboardingTaskResponse Task
        { get; init; } = new();

    public OnboardingProgressResponse Progress
        { get; init; } = new();

    public bool IsReplay { get; init; }
}
