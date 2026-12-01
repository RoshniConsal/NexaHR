namespace NexaHR.Application.DTOs.Onboarding;

public sealed class OnboardingProgressResponse
{
    public int TotalTasks { get; init; }

    public int CompletedTasks { get; init; }

    public int PendingTasks { get; init; }

    public int OverdueTasks { get; init; }

    public decimal CompletionPercentage { get; init; }

    public bool IsComplete { get; init; }
}
