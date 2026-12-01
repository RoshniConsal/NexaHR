namespace NexaHR.Application.DTOs.Interviews;

public sealed record InterviewOperationResult<T>(
    bool Success,
    string Code,
    string Message,
    T? Data = default
);

public sealed record InterviewScheduleItem(
    Guid InterviewId,
    Guid ApplicationId,
    Guid VacancyId,
    string JobTitle,
    int RoundNumber,
    string Label,
    DateTime StartsAtUtc,
    DateTime EndsAtUtc,
    string Mode,
    string Location,
    string Status
);

public sealed record InterviewListResponse(
    IReadOnlyList<InterviewScheduleItem> Items,
    int Page,
    int PageSize,
    int TotalCount
);

public sealed record InterviewCriterionResponse(
    Guid VacancyCriterionId,
    string Label
);

public sealed record InterviewRatingResponse(
    Guid VacancyCriterionId,
    string CriterionLabel,
    int Rating,
    string EvidenceComment
);

public sealed record InterviewFeedbackResponse(
    Guid FeedbackId,
    int Version,
    string Recommendation,
    string Summary,
    Guid ReviewerUserId,
    DateTime CreatedAtUtc,
    IReadOnlyList<InterviewRatingResponse> Ratings
);

public sealed record InterviewHrDetails(
    Guid CandidateUserId,
    string CandidateName,
    string? Interviewers,
    int CurrentFeedbackVersion,
    IReadOnlyList<InterviewCriterionResponse> Criteria,
    InterviewFeedbackResponse? CurrentFeedback,
    string RowVersion,
    string ApplicationRowVersion
);

public sealed record InterviewDetailsResponse(
    InterviewScheduleItem Schedule,
    DateTime CreatedAtUtc,
    DateTime? CompletedAtUtc,
    DateTime? CancelledAtUtc,
    InterviewHrDetails? HrDetails
);

public sealed record InterviewScheduleHistoryItem(
    Guid EventId,
    int Sequence,
    string Action,
    DateTime? PreviousStartsAtUtc,
    DateTime? PreviousEndsAtUtc,
    string? PreviousMode,
    string? PreviousLocation,
    DateTime? NewStartsAtUtc,
    DateTime? NewEndsAtUtc,
    string? NewMode,
    string? NewLocation,
    string? Reason,
    Guid? ActorUserId,
    DateTime CreatedAtUtc
);

public sealed record InterviewHistoryResponse(
    Guid InterviewId,
    IReadOnlyList<InterviewScheduleHistoryItem> ScheduleHistory,
    IReadOnlyList<InterviewFeedbackResponse>? FeedbackHistory
);
