namespace NexaHR.Application.DTOs.Offers;

public sealed record OfferOperationResult<T>(
    bool Success,
    string Code,
    string Message,
    T? Data = default);

public sealed record OfferListItem(
    Guid OfferId,
    Guid ApplicationId,
    Guid VacancyId,
    int CurrentVersion,
    string Position,
    string EmploymentType,
    DateOnly ProposedJoiningDate,
    string Status,
    DateTime ResponseDeadlineUtc,
    DateTime IssuedAtUtc,
    bool IsResponseAllowed);

public sealed record OfferListResponse(
    IReadOnlyList<OfferListItem> Items,
    int Page,
    int PageSize,
    int TotalCount);

public sealed record OfferCandidateResponse(
    Guid ResponseId,
    int Version,
    string Decision,
    bool AcknowledgedTerms,
    DateTime AcknowledgedAtUtc,
    DateTime RespondedAtUtc);

public sealed record OfferVersionSummary(
    int Version,
    string Status,
    DateTime IssuedAtUtc,
    DateTime ResponseDeadlineUtc,
    DateTime? StatusChangedAtUtc);

public sealed record OfferLifecycleItem(
    int Sequence,
    string Action,
    string? PreviousStatus,
    string NewStatus,
    DateTime CreatedAtUtc,
    Guid? ActorUserId,
    string? ActorRole,
    string? Reason);

public sealed record OfferHrDetails(
    Guid CandidateUserId,
    string CandidateName,
    Guid IssuedByUserId,
    string SelectionReason,
    string? CandidateInterestConfirmation,
    string OfferRowVersion,
    string ApplicationRowVersion);

public sealed record OfferDetailsResponse(
    Guid OfferId,
    Guid OfferVersionId,
    Guid ApplicationId,
    Guid VacancyId,
    Guid VacancyRevisionId,
    int Version,
    int CurrentVersion,
    string Position,
    string EmploymentType,
    DateOnly ProposedJoiningDate,
    string Terms,
    string Status,
    DateTime ResponseDeadlineUtc,
    DateTime IssuedAtUtc,
    DateTime? StatusChangedAtUtc,
    bool IsResponseAllowed,
    string RowVersion,
    OfferCandidateResponse? Response,
    IReadOnlyList<OfferVersionSummary> Versions,
    IReadOnlyList<OfferLifecycleItem> History,
    OfferHrDetails? HrDetails);

public sealed record OfferResponseResult(
    Guid OfferId,
    int Version,
    string Status,
    string ApplicationStage,
    OfferCandidateResponse Response);

public sealed record OfferDocumentResponse(
    byte[] Content,
    string ContentType,
    string FileName);
