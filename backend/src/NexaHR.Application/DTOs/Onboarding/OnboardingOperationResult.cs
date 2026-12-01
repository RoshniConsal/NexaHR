namespace NexaHR.Application.DTOs.Onboarding;

public sealed record OnboardingOperationResult<T>(
    bool Success,
    string Code,
    string Message,
    T? Data = default);
