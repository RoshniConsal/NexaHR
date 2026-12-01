using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Offers;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Offers;

public sealed partial class OfferService
{
    // API-108: Candidate response to the exact current offer version.
    public async Task<OfferOperationResult<OfferResponseResult>>
        RespondAsync(
            Guid actorUserId,
            Guid offerId,
            RespondToOfferRequest request,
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

            if (role != AppRoles.Candidate)
            {
                return Fail<OfferResponseResult>(
                    "Forbidden",
                    "Only the Candidate may respond.");
            }

            if (request is null ||
                offerId == Guid.Empty ||
                request.Version < 1 ||
                !OfferResponseDecisions.IsValid(
                    request.Decision) ||
                !request.AcknowledgedTerms ||
                !TryParseRowVersion(
                    request.RowVersion,
                    out var expectedVersion))
            {
                return Fail<OfferResponseResult>(
                    "ValidationError",
                    "Exact offer version, decision and acknowledgement are required.");
            }

            var offer = await _db.Offers
                .SingleOrDefaultAsync(x =>
                    x.Id == offerId &&
                    _db.CandidateApplications.Any(a =>
                        a.Id == x.ApplicationId &&
                        a.CandidateUserId == actorUserId),
                    cancellationToken);

            if (offer is null)
            {
                return Fail<OfferResponseResult>(
                    "NotFound",
                    "Offer not found.");
            }

            var application =
                await _db.CandidateApplications
                    .SingleAsync(x =>
                        x.Id == offer.ApplicationId &&
                        x.CandidateUserId == actorUserId,
                        cancellationToken);

            if (request.Version != offer.CurrentVersion)
            {
                return Fail<OfferResponseResult>(
                    "Conflict",
                    "The requested offer version is no longer current.");
            }

            var version = await _db.OfferVersions
                .SingleOrDefaultAsync(x =>
                    x.OfferId == offer.Id &&
                    x.Version == request.Version,
                    cancellationToken);

            if (version is null ||
                version.VacancyRevisionId !=
                    application.VacancyRevisionId)
            {
                return Fail<OfferResponseResult>(
                    "Conflict",
                    "Offer version is inconsistent.");
            }

            var now = DateTime.UtcNow;

            if (!await HasConsistentApplicationStageAsync(
                    application,
                    now,
                    cancellationToken))
            {
                return Fail<OfferResponseResult>(
                    "Conflict",
                    "Application stage history is inconsistent.");
            }

            var details = await BuildDetailsAsync(
                offer,
                application,
                version.Version,
                AppRoles.Candidate,
                cancellationToken);

            if (!details.Success)
            {
                return Fail<OfferResponseResult>(
                    details.Code,
                    details.Message);
            }

            var existing = await _db.OfferResponses
                .AsNoTracking()
                .SingleOrDefaultAsync(x =>
                    x.OfferVersionId == version.Id,
                    cancellationToken);

            // Identical replay must not create another response,
            // notification or audit event.
            if (existing is not null)
            {
                var acceptedReplay =
                    existing.Decision ==
                        OfferResponseDecisions.Accept &&
                    version.Status == OfferStatuses.Accepted &&
                    application.Stage ==
                        ApplicationStatuses.OfferAccepted;

                var declinedReplay =
                    existing.Decision ==
                        OfferResponseDecisions.Decline &&
                    version.Status == OfferStatuses.Declined &&
                    (application.Stage ==
                        ApplicationStatuses.OfferDeclined ||
                     application.Stage ==
                        ApplicationStatuses.UnderReview);

                if (existing.CandidateUserId == actorUserId &&
                    existing.Decision == request.Decision &&
                    existing.AcknowledgedTerms &&
                    (acceptedReplay || declinedReplay))
                {
                    await transaction.CommitAsync(
                        CancellationToken.None);

                    return Ok(
                        new OfferResponseResult(
                            offer.Id,
                            version.Version,
                            version.Status,
                            acceptedReplay
                                ? ApplicationStatuses.OfferAccepted
                                : ApplicationStatuses.OfferDeclined,
                            MapCandidateResponse(
                                version.Version,
                                existing)),
                        "Offer response already recorded.");
                }

                return Fail<OfferResponseResult>(
                    "Conflict",
                    "An incompatible response or application state exists.");
            }

            if (!version.RowVersion.SequenceEqual(
                    expectedVersion))
            {
                return Fail<OfferResponseResult>(
                    "Conflict",
                    "Offer version has changed.");
            }

            if (!IsResponseAllowed(
                    AppRoles.Candidate,
                    offer,
                    version,
                    application,
                    now))
            {
                return Fail<OfferResponseResult>(
                    "Conflict",
                    "This offer is no longer available for response.");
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
                return Fail<OfferResponseResult>(
                    "Conflict",
                    "Offer lifecycle history is inconsistent.");
            }

            // Refresh the time after database validations.
            now = DateTime.UtcNow;

            if (now >= version.ResponseDeadlineUtc)
            {
                return Fail<OfferResponseResult>(
                    "Conflict",
                    "Offer response deadline has elapsed.");
            }

            var accepted =
                request.Decision ==
                    OfferResponseDecisions.Accept;

            var nextStatus = accepted
                ? OfferStatuses.Accepted
                : OfferStatuses.Declined;

            var nextStage = accepted
                ? ApplicationStatuses.OfferAccepted
                : ApplicationStatuses.OfferDeclined;

            var response = new OfferResponse
            {
                OfferVersionId = version.Id,
                CandidateUserId = actorUserId,
                Decision = request.Decision,
                AcknowledgedTerms = true,
                AcknowledgedAtUtc = now,
                RespondedAtUtc = now
            };

            _db.OfferResponses.Add(response);

            version.Status = nextStatus;
            version.StatusChangedAtUtc = now;

            _db.OfferLifecycleEvents.Add(
                new OfferLifecycleEvent
                {
                    OfferVersionId = version.Id,
                    Sequence = 2,
                    Action = accepted
                        ? OfferLifecycleActions.Accepted
                        : OfferLifecycleActions.Declined,
                    PreviousStatus =
                        OfferStatuses.AwaitingResponse,
                    NewStatus = nextStatus,
                    ActorUserId = actorUserId,
                    ActorRole = AppRoles.Candidate,
                    CreatedAtUtc = now
                });

            var previousStage = application.Stage;

            application.Stage = nextStage;
            application.UpdatedAtUtc = now;

            offer.UpdatedAtUtc = now;

            _db.Entry(application)
                .Property(x => x.UpdatedAtUtc)
                .IsModified = true;

            _db.Entry(offer)
                .Property(x => x.UpdatedAtUtc)
                .IsModified = true;

            _db.ApplicationStageEvents.Add(
                new ApplicationStageEvent
                {
                    ApplicationId = application.Id,
                    ActorUserId = actorUserId,
                    ActorRole = AppRoles.Candidate,
                    FromStage = previousStage,
                    ToStage = nextStage,
                    Reason = accepted
                        ? "Candidate accepted the offer."
                        : "Candidate declined the offer.",
                    AtUtc = now
                });

            StageOfferAudit(
                actorUserId,
                AppRoles.Candidate,
                accepted
                    ? "OfferAccepted"
                    : "OfferDeclined",
                version.Id);

            await StageResponsibleHrNotificationAsync(
                version,
                accepted
                    ? "OfferAcceptedForHr"
                    : "OfferDeclinedForHr",
                accepted
                    ? "Employment offer accepted"
                    : "Employment offer declined",
                accepted
                    ? "A Candidate accepted an employment offer. Review the application for activation."
                    : "A Candidate declined an employment offer. Review the application for follow-up.",
                now,
                cancellationToken);

            if (DateTime.UtcNow >=
                version.ResponseDeadlineUtc)
            {
                return Fail<OfferResponseResult>(
                    "Conflict",
                    "Offer response deadline has elapsed.");
            }

            await _db.SaveChangesAsync(
                cancellationToken);

            var result = new OfferResponseResult(
                offer.Id,
                version.Version,
                nextStatus,
                nextStage,
                MapCandidateResponse(
                    version.Version,
                    response));

            await transaction.CommitAsync(
                CancellationToken.None);

            return Ok(result);
        }
        catch (DbUpdateConcurrencyException)
        {
            _db.ChangeTracker.Clear();

            return Fail<OfferResponseResult>(
                "Conflict",
                "Offer or application has changed.");
        }
        catch (Exception exception)
            when (IsOfferResponseSqlConflict(exception))
        {
            _db.ChangeTracker.Clear();

            return Fail<OfferResponseResult>(
                "Conflict",
                "Concurrent offer response detected.");
        }
    }

    // EF Core can wrap SQL deadlocks in multiple exceptions.
    // Only recognized SQL concurrency conflicts are translated.
    private static bool IsOfferResponseSqlConflict(
        Exception exception)
    {
        for (Exception? current = exception;
             current is not null;
             current = current.InnerException)
        {
            if (current is SqlException sql &&
                sql.Number is 1205 or 2601 or 2627)
            {
                return true;
            }
        }

        return false;
    }
}
