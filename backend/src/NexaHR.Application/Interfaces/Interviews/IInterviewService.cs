using NexaHR.Application.DTOs.Interviews;

namespace NexaHR.Application.Interfaces.Interviews;

public interface IInterviewService
{
    // API-097
    Task<InterviewOperationResult<InterviewListResponse>>
        GetInterviewsAsync(
            Guid actorUserId,
            InterviewListQuery query,
            CancellationToken cancellationToken = default);

    // API-098
    Task<InterviewOperationResult<InterviewDetailsResponse>>
        ScheduleInterviewAsync(
            Guid actorUserId,
            Guid applicationId,
            ScheduleInterviewRequest request,
            CancellationToken cancellationToken = default);

    // API-099
    Task<InterviewOperationResult<InterviewDetailsResponse>>
        GetInterviewAsync(
            Guid actorUserId,
            Guid interviewId,
            CancellationToken cancellationToken = default);

    // API-100
    Task<InterviewOperationResult<InterviewDetailsResponse>>
        RescheduleInterviewAsync(
            Guid actorUserId,
            Guid interviewId,
            RescheduleInterviewRequest request,
            CancellationToken cancellationToken = default);

    // API-101
    Task<InterviewOperationResult<InterviewDetailsResponse>>
        CancelInterviewAsync(
            Guid actorUserId,
            Guid interviewId,
            CancelInterviewRequest request,
            CancellationToken cancellationToken = default);

    // API-102
    Task<InterviewOperationResult<InterviewDetailsResponse>>
        SaveFeedbackAsync(
            Guid actorUserId,
            Guid interviewId,
            SaveInterviewFeedbackRequest request,
            CancellationToken cancellationToken = default);

    // API-103
    Task<InterviewOperationResult<InterviewDetailsResponse>>
        CompleteInterviewAsync(
            Guid actorUserId,
            Guid interviewId,
            CompleteInterviewRequest request,
            CancellationToken cancellationToken = default);

    // API-104
    Task<InterviewOperationResult<InterviewHistoryResponse>>
        GetInterviewHistoryAsync(
            Guid actorUserId,
            Guid interviewId,
            CancellationToken cancellationToken = default);
}
