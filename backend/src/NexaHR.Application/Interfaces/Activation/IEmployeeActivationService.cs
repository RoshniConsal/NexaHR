using NexaHR.Application.DTOs.Activation;

namespace NexaHR.Application.Interfaces.Activation;

public interface IEmployeeActivationService
{
    // API-111
    Task<ActivationOperationResult<ApplicationWorkEmailVerificationResponse>>
        RequestWorkEmailVerificationAsync(
            Guid actorUserId,
            Guid applicationId,
            RequestApplicationWorkEmailVerificationRequest request,
            CancellationToken cancellationToken = default);

    // API-112
    Task<ActivationOperationResult<bool>>
        ConfirmWorkEmailVerificationAsync(
            Guid applicationId,
            ConfirmApplicationWorkEmailVerificationRequest request,
            CancellationToken cancellationToken = default);

    // API-113
    Task<ActivationOperationResult<EmployeeActivationResponse>>
        ActivateAsync(
            Guid actorUserId,
            Guid applicationId,
            string idempotencyKey,
            ActivateEmployeeRequest request,
            CancellationToken cancellationToken = default);
}
