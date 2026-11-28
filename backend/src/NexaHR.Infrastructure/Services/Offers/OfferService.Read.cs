using System.Data;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Offers;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Offers;

public sealed partial class OfferService
{
    // API-105: Role-scoped offer listing.
    public async Task<OfferOperationResult<OfferListResponse>>
        ListAsync(
            Guid actorUserId,
            OfferListQuery query,
            CancellationToken cancellationToken = default)
    {
        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        var role = await GetActorRoleAsync(
            actorUserId,
            cancellationToken);

        if (!CanRead(role))
        {
            return Fail<OfferListResponse>(
                "Forbidden",
                "Access denied.");
        }

        if (query is null ||
            !ValidPage(query.Page, query.PageSize) ||
            (query.Status is not null &&
             !OfferStatuses.IsValid(query.Status)))
        {
            return Fail<OfferListResponse>(
                "ValidationError",
                "Invalid offer filters.");
        }

        var now = DateTime.UtcNow;

        var applications = VisibleApplications(
            actorUserId,
            role!);

        if (query.ApplicationId.HasValue)
        {
            applications = applications.Where(x =>
                x.Id == query.ApplicationId.Value);
        }

        if (query.VacancyId.HasValue)
        {
            applications = applications.Where(x =>
                x.VacancyId == query.VacancyId.Value);
        }

        var records =
            from offer in _db.Offers.AsNoTracking()
            join application in applications
                on offer.ApplicationId equals application.Id
            join version in _db.OfferVersions.AsNoTracking()
                on new
                {
                    OfferId = offer.Id,
                    Version = offer.CurrentVersion
                }
                equals new
                {
                    version.OfferId,
                    version.Version
                }
            where version.VacancyRevisionId ==
                application.VacancyRevisionId
            select new
            {
                Offer = offer,
                Application = application,
                Version = version,
                Status =
                    version.Status ==
                        OfferStatuses.AwaitingResponse &&
                    version.ResponseDeadlineUtc <= now
                        ? OfferStatuses.Expired
                        : version.Status
            };

        if (query.Status is not null)
        {
            records = records.Where(x =>
                x.Status == query.Status);
        }

        var totalCount = await records.CountAsync(
            cancellationToken);

        var rows = await records
            .OrderByDescending(x => x.Version.IssuedAtUtc)
            .ThenBy(x => x.Offer.Id)
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .ToListAsync(cancellationToken);

        var items = rows.Select(x =>
            new OfferListItem(
                x.Offer.Id,
                x.Application.Id,
                x.Application.VacancyId,
                x.Offer.CurrentVersion,
                x.Version.Position,
                x.Version.EmploymentType,
                x.Version.ProposedJoiningDate,
                x.Status,
                AsUtc(x.Version.ResponseDeadlineUtc),
                AsUtc(x.Version.IssuedAtUtc),
                IsResponseAllowed(
                    role!,
                    x.Offer,
                    x.Version,
                    x.Application,
                    now)))
            .ToList();

        await transaction.CommitAsync(
            cancellationToken);

        return Ok(new OfferListResponse(
            items,
            query.Page,
            query.PageSize,
            totalCount));
    }

    // API-107: Authorized exact-version offer details.
    public async Task<OfferOperationResult<OfferDetailsResponse>>
        GetAsync(
            Guid actorUserId,
            Guid offerId,
            int? version,
            CancellationToken cancellationToken = default)
    {
        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        var role = await GetActorRoleAsync(
            actorUserId,
            cancellationToken);

        if (!CanRead(role))
        {
            return Fail<OfferDetailsResponse>(
                "Forbidden",
                "Access denied.");
        }

        if (offerId == Guid.Empty ||
            (version.HasValue && version.Value < 1))
        {
            return Fail<OfferDetailsResponse>(
                "ValidationError",
                "Invalid offer identifier or version.");
        }

        var applications = VisibleApplications(
            actorUserId,
            role!);

        var record = await (
            from offer in _db.Offers.AsNoTracking()
            join application in applications
                on offer.ApplicationId equals application.Id
            where offer.Id == offerId
            select new
            {
                Offer = offer,
                Application = application
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (record is null)
        {
            return Fail<OfferDetailsResponse>(
                "NotFound",
                "Offer not found.");
        }

        var selectedVersion =
            version ?? record.Offer.CurrentVersion;

        if (selectedVersion >
            record.Offer.CurrentVersion)
        {
            return Fail<OfferDetailsResponse>(
                "NotFound",
                "Offer version not found.");
        }

        var result = await BuildDetailsAsync(
            record.Offer,
            record.Application,
            selectedVersion,
            role!,
            cancellationToken);

        await transaction.CommitAsync(
            cancellationToken);

        return result;
    }

    private async Task<
        OfferOperationResult<OfferDetailsResponse>>
        BuildDetailsAsync(
            Offer offer,
            CandidateApplication application,
            int selectedVersion,
            string role,
            CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;

        var versions = await _db.OfferVersions
            .AsNoTracking()
            .Where(x => x.OfferId == offer.Id)
            .OrderBy(x => x.Version)
            .ToListAsync(cancellationToken);

        if (offer.ApplicationId != application.Id ||
            offer.CurrentVersion < 1 ||
            versions.Count != offer.CurrentVersion ||
            versions.Where((x, index) =>
                x.Version != index + 1 ||
                x.VacancyRevisionId !=
                    application.VacancyRevisionId)
                .Any())
        {
            return Fail<OfferDetailsResponse>(
                "Conflict",
                "Offer version history is inconsistent.");
        }

        var version = versions.SingleOrDefault(x =>
            x.Version == selectedVersion);

        if (version is null)
        {
            return Fail<OfferDetailsResponse>(
                "NotFound",
                "Offer version not found.");
        }

        var response = await _db.OfferResponses
            .AsNoTracking()
            .SingleOrDefaultAsync(x =>
                x.OfferVersionId == version.Id,
                cancellationToken);

        if (response is not null &&
            response.CandidateUserId !=
                application.CandidateUserId)
        {
            return Fail<OfferDetailsResponse>(
                "Conflict",
                "Offer response ownership is inconsistent.");
        }

        var history = await _db.OfferLifecycleEvents
            .AsNoTracking()
            .Where(x => x.OfferVersionId == version.Id)
            .OrderBy(x => x.Sequence)
            .ToListAsync(cancellationToken);

        if (history.Count == 0 ||
            history.Where((x, index) =>
                x.Sequence != index + 1).Any() ||
            history[0].Action !=
                OfferLifecycleActions.Issued ||
            history[0].NewStatus !=
                OfferStatuses.AwaitingResponse ||
            history[^1].NewStatus != version.Status)
        {
            return Fail<OfferDetailsResponse>(
                "Conflict",
                "Offer lifecycle history is inconsistent.");
        }

        var isHr = role == AppRoles.HRManager;

        OfferHrDetails? hrDetails = null;

        if (isHr)
        {
            var candidate = await _db.Users
                .AsNoTracking()
                .SingleOrDefaultAsync(x =>
                    x.Id == application.CandidateUserId,
                    cancellationToken);

            if (candidate is null)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Candidate record is unavailable.");
            }

            hrDetails = new OfferHrDetails(
                candidate.Id,
                candidate.FullName,
                version.IssuedByUserId,
                version.SelectionReason,
                version.CandidateInterestConfirmation,
                Convert.ToBase64String(offer.RowVersion),
                Convert.ToBase64String(
                    application.RowVersion));
        }

        var versionSummaries = versions
            .Select(x => new OfferVersionSummary(
                x.Version,
                EffectiveStatus(x, now),
                AsUtc(x.IssuedAtUtc),
                AsUtc(x.ResponseDeadlineUtc),
                AsNullableUtc(x.StatusChangedAtUtc)))
            .ToList();

        var historyItems = history
            .Select(x => new OfferLifecycleItem(
                x.Sequence,
                x.Action,
                x.PreviousStatus,
                x.NewStatus,
                AsUtc(x.CreatedAtUtc),
                isHr ? x.ActorUserId : null,
                isHr ? x.ActorRole : null,
                isHr ? x.Reason : null))
            .ToList();

        var candidateResponse = response is null
            ? null
            : MapCandidateResponse(
                version.Version,
                response);

        return Ok(new OfferDetailsResponse(
            offer.Id,
            version.Id,
            application.Id,
            application.VacancyId,
            version.VacancyRevisionId,
            version.Version,
            offer.CurrentVersion,
            version.Position,
            version.EmploymentType,
            version.ProposedJoiningDate,
            version.Terms,
            EffectiveStatus(version, now),
            AsUtc(version.ResponseDeadlineUtc),
            AsUtc(version.IssuedAtUtc),
            AsNullableUtc(version.StatusChangedAtUtc),
            IsResponseAllowed(
                role,
                offer,
                version,
                application,
                now),
            Convert.ToBase64String(version.RowVersion),
            candidateResponse,
            versionSummaries,
            historyItems,
            hrDetails));
    }

    private static OfferCandidateResponse
        MapCandidateResponse(
            int version,
            OfferResponse response)
    {
        return new OfferCandidateResponse(
            response.Id,
            version,
            response.Decision,
            response.AcknowledgedTerms,
            AsUtc(response.AcknowledgedAtUtc),
            AsUtc(response.RespondedAtUtc));
    }
}
