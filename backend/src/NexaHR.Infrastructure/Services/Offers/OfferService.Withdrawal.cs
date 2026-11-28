using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Offers;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Offers;

public sealed partial class OfferService
{
    // API-109: Withdraw an unanswered current offer version.
    public async Task<OfferOperationResult<OfferDetailsResponse>>
        WithdrawAsync(
            Guid actorUserId,
            Guid offerId,
            WithdrawOfferRequest request,
            CancellationToken cancellationToken = default)
    {
        try
        {
            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable,
                    cancellationToken);

            var role = await GetActorRoleAsync(
                actorUserId,
                cancellationToken);

            if (!CanManage(role))
            {
                return Fail<OfferDetailsResponse>(
                    "Forbidden",
                    "Only HR may withdraw an offer.");
            }

            if (request is null ||
                offerId == Guid.Empty ||
                request.Version < 1 ||
                string.IsNullOrWhiteSpace(request.Reason) ||
                request.Reason.Length > 2000 ||
                !TryParseRowVersion(
                    request.RowVersion,
                    out var expectedVersion))
            {
                return Fail<OfferDetailsResponse>(
                    "ValidationError",
                    "Offer version, reason and row version are required.");
            }

            var offer = await _db.Offers
                .SingleOrDefaultAsync(
                    x => x.Id == offerId,
                    cancellationToken);

            if (offer is null)
            {
                return Fail<OfferDetailsResponse>(
                    "NotFound",
                    "Offer not found.");
            }

            if (request.Version != offer.CurrentVersion)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "The requested offer version is no longer current.");
            }

            var application =
                await _db.CandidateApplications
                    .SingleOrDefaultAsync(
                        x => x.Id == offer.ApplicationId,
                        cancellationToken);

            var version = await _db.OfferVersions
                .SingleOrDefaultAsync(x =>
                    x.OfferId == offer.Id &&
                    x.Version == offer.CurrentVersion,
                    cancellationToken);

            if (application is null ||
                version is null ||
                version.VacancyRevisionId !=
                    application.VacancyRevisionId)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Offer or application state is inconsistent.");
            }

            if (!version.RowVersion.SequenceEqual(
                    expectedVersion))
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Offer version has changed.");
            }

            var now = DateTime.UtcNow;

            if (application.Stage !=
                    ApplicationStatuses.OfferSent ||
                EffectiveStatus(version, now) !=
                    OfferStatuses.AwaitingResponse)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Only an unanswered active offer may be withdrawn.");
            }

            if (!await HasConsistentApplicationStageAsync(
                    application,
                    now,
                    cancellationToken))
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Application stage history is inconsistent.");
            }

            var details = await BuildDetailsAsync(
                offer,
                application,
                version.Version,
                AppRoles.HRManager,
                cancellationToken);

            if (!details.Success)
            {
                return details;
            }

            if (await _db.OfferResponses.AnyAsync(
                    x => x.OfferVersionId == version.Id,
                    cancellationToken))
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "An answered offer cannot be withdrawn.");
            }

            var history = await _db.OfferLifecycleEvents
                .AsNoTracking()
                .Where(x =>
                    x.OfferVersionId == version.Id)
                .OrderBy(x => x.Sequence)
                .ToListAsync(cancellationToken);

            if (history.Count != 1 ||
                history[0].Sequence != 1 ||
                history[0].Action !=
                    OfferLifecycleActions.Issued ||
                history[0].NewStatus !=
                    OfferStatuses.AwaitingResponse ||
                history[0].CreatedAtUtc > now ||
                version.IssuedAtUtc > now)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Offer lifecycle history is inconsistent.");
            }

            now = DateTime.UtcNow;

            if (now >= version.ResponseDeadlineUtc)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Offer response deadline has elapsed.");
            }

            version.Status = OfferStatuses.Withdrawn;
            version.StatusChangedAtUtc = now;

            offer.UpdatedAtUtc = now;
            application.UpdatedAtUtc = now;

            _db.Entry(offer)
                .Property(x => x.UpdatedAtUtc)
                .IsModified = true;

            _db.Entry(application)
                .Property(x => x.UpdatedAtUtc)
                .IsModified = true;

            _db.OfferLifecycleEvents.Add(
                new OfferLifecycleEvent
                {
                    OfferVersionId = version.Id,
                    Sequence = 2,
                    Action = OfferLifecycleActions.Withdrawn,
                    PreviousStatus =
                        OfferStatuses.AwaitingResponse,
                    NewStatus = OfferStatuses.Withdrawn,
                    ActorUserId = actorUserId,
                    ActorRole = AppRoles.HRManager,
                    Reason = request.Reason.Trim(),
                    CreatedAtUtc = now
                });

            StageOfferAudit(
                actorUserId,
                AppRoles.HRManager,
                "OfferWithdrawn",
                version.Id);

            StageOfferNotification(
                application.CandidateUserId,
                version.Id,
                "OfferWithdrawn",
                "Employment offer withdrawn",
                "An employment offer has been withdrawn and is no longer available for response.",
                now);

            if (DateTime.UtcNow >=
                version.ResponseDeadlineUtc)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Offer response deadline has elapsed.");
            }

            await _db.SaveChangesAsync(
                cancellationToken);

            var result = await BuildDetailsAsync(
                offer,
                application,
                version.Version,
                AppRoles.HRManager,
                cancellationToken);

            if (!result.Success)
            {
                return result;
            }

            await transaction.CommitAsync(
                CancellationToken.None);

            return result;
        }
        catch (DbUpdateConcurrencyException)
        {
            _db.ChangeTracker.Clear();

            return Fail<OfferDetailsResponse>(
                "Conflict",
                "Offer or application has changed.");
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is SqlException sql &&
                sql.Number is 2601 or 2627 or 1205)
        {
            _db.ChangeTracker.Clear();

            return Fail<OfferDetailsResponse>(
                "Conflict",
                "Concurrent offer operation detected.");
        }
        catch (SqlException exception)
            when (exception.Number == 1205)
        {
            _db.ChangeTracker.Clear();

            return Fail<OfferDetailsResponse>(
                "Conflict",
                "Concurrent offer operation detected.");
        }
    }
}
