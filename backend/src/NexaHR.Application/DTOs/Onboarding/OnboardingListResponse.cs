namespace NexaHR.Application.DTOs.Onboarding;

public sealed class OnboardingListResponse
{
    public IReadOnlyList<OnboardingTaskResponse> Items
        { get; init; } = [];

    public OnboardingProgressResponse Progress
        { get; init; } = new();

    public int Page { get; init; }

    public int PageSize { get; init; }

    public int TotalCount { get; init; }
}
