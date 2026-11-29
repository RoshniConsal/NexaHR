using NexaHR.Application.DTOs.Onboarding;

namespace NexaHR.Application.Interfaces.Onboarding;

public interface IOnboardingService
{
    // API-114: Role-scoped task list and progress.
    Task<OnboardingOperationResult<OnboardingListResponse>>
        GetOnboardingAsync(
            Guid actorUserId,
            OnboardingListQuery query,
            CancellationToken cancellationToken = default);

    // API-115: Authorized employee checklist.
    Task<OnboardingOperationResult<EmployeeOnboardingResponse>>
        GetEmployeeOnboardingAsync(
            Guid actorUserId,
            Guid employeeId,
            CancellationToken cancellationToken = default);

    // API-116: Complete an owned non-policy task.
    Task<OnboardingOperationResult<OnboardingCompletionResponse>>
        CompleteTaskAsync(
            Guid actorUserId,
            Guid taskId,
            CompleteOnboardingTaskRequest request,
            CancellationToken cancellationToken = default);
}
