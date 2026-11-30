using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Application.Interfaces.Leave;

namespace NexaHR.Application.Interfaces.LeaveManagement;

public interface ILeaveManagementService
{
    // API-126: Preview own leave eligibility.
    Task<LeaveServiceResult<LeavePreviewResponse>>
        PreviewAsync(
            Guid actorUserId,
            LeavePreviewRequest request,
            CancellationToken cancellationToken = default);

    // API-127: Own requests or authorized approval inbox.
    Task<LeaveServiceResult<LeaveRequestPageResponse>>
        GetRequestsAsync(
            Guid actorUserId,
            LeaveRequestQuery query,
            CancellationToken cancellationToken = default);

    // API-128: Submit own leave request.
    Task<LeaveServiceResult<LeaveRequestDetailResponse>>
        CreateRequestAsync(
            Guid actorUserId,
            CreateLeaveRequest request,
            CancellationToken cancellationToken = default);

    // API-129: Permitted leave request details.
    Task<LeaveServiceResult<LeaveRequestDetailResponse>>
        GetRequestByIdAsync(
            Guid actorUserId,
            Guid requestId,
            CancellationToken cancellationToken = default);

    // API-130: Current approval impact preview.
    Task<LeaveServiceResult<LeaveApprovalImpactResponse>>
        GetApprovalImpactAsync(
            Guid actorUserId,
            Guid requestId,
            CancellationToken cancellationToken = default);

    // API-131: Independent leave approval or rejection.
    Task<LeaveServiceResult<LeaveRequestDetailResponse>>
        DecideRequestAsync(
            Guid actorUserId,
            Guid requestId,
            LeaveRequestDecisionRequest request,
            CancellationToken cancellationToken = default);

    // API-132: Withdraw own pending request.
    Task<LeaveServiceResult<LeaveRequestDetailResponse>>
        CancelPendingRequestAsync(
            Guid actorUserId,
            Guid requestId,
            PendingLeaveCancellationRequest request,
            CancellationToken cancellationToken = default);

    // API-133: Request cancellation of future approved leave.
    Task<LeaveServiceResult<LeaveCancellationDetailResponse>>
        CreateCancellationAsync(
            Guid actorUserId,
            Guid requestId,
            CreateLeaveCancellationRequest request,
            CancellationToken cancellationToken = default);

    // API-134: Permitted cancellation details.
    Task<LeaveServiceResult<LeaveCancellationDetailResponse>>
        GetCancellationByIdAsync(
            Guid actorUserId,
            Guid cancellationId,
            CancellationToken cancellationToken = default);

    // API-135: Independent cancellation decision.
    Task<LeaveServiceResult<LeaveCancellationDetailResponse>>
        DecideCancellationAsync(
            Guid actorUserId,
            Guid cancellationId,
            LeaveCancellationDecisionRequest request,
            CancellationToken cancellationToken = default);
}
