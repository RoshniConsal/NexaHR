using NexaHR.Application.DTOs.Offers;

namespace NexaHR.Application.Interfaces.Offers;

public interface IOfferService
{
    // API-105
    Task<OfferOperationResult<OfferListResponse>> ListAsync(
        Guid actorUserId,
        OfferListQuery query,
        CancellationToken cancellationToken = default);

    // API-106
    Task<OfferOperationResult<OfferDetailsResponse>> IssueAsync(
        Guid actorUserId,
        Guid applicationId,
        IssueOfferRequest request,
        CancellationToken cancellationToken = default);

    // API-107
    Task<OfferOperationResult<OfferDetailsResponse>> GetAsync(
        Guid actorUserId,
        Guid offerId,
        int? version,
        CancellationToken cancellationToken = default);

    // API-108
    Task<OfferOperationResult<OfferResponseResult>> RespondAsync(
        Guid actorUserId,
        Guid offerId,
        RespondToOfferRequest request,
        CancellationToken cancellationToken = default);

    // API-109
    Task<OfferOperationResult<OfferDetailsResponse>> WithdrawAsync(
        Guid actorUserId,
        Guid offerId,
        WithdrawOfferRequest request,
        CancellationToken cancellationToken = default);

    // API-110
    Task<OfferOperationResult<OfferDocumentResponse>> GetDocumentAsync(
        Guid actorUserId,
        Guid offerId,
        int? version,
        CancellationToken cancellationToken = default);
}
