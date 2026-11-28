using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Applications;

public sealed partial class ApplicationService
{
    private async Task StageOfferWithdrawalInvalidationAsync(
        CandidateApplication application,
        Guid actorUserId,
        DateTime now,
        CancellationToken cancellationToken)
    {
        if (_db.Database.CurrentTransaction is null ||
            application.CandidateUserId != actorUserId)
        {
            throw new InvalidOperationException(
                "Offer invalidation requires an authorized transaction.");
        }

        var offer = await _db.Offers
            .SingleOrDefaultAsync(
                x => x.ApplicationId == application.Id,
                cancellationToken);

        if (offer is null)
        {
            if (application.Stage is
                ApplicationStatuses.OfferSent or
                ApplicationStatuses.OfferAccepted or
                ApplicationStatuses.OfferDeclined)
            {
                throw new InvalidOperationException(
                    "Expected offer is unavailable.");
            }

            return;
        }

        var versions = await _db.OfferVersions
            .Where(x => x.OfferId == offer.Id)
            .OrderBy(x => x.Version)
            .ToListAsync(cancellationToken);

        if (versions.Count == 0 ||
            versions.Count != offer.CurrentVersion ||
            versions.Where((x, index) =>
                x.Version != index + 1 ||
                x.VacancyRevisionId !=
                    application.VacancyRevisionId ||
                !OfferStatuses.IsValid(x.Status))
                .Any())
        {
            throw new InvalidOperationException(
                "Offer version history is inconsistent.");
        }

        var version = versions[^1];

        if (versions.Take(versions.Count - 1).Any(x =>
                x.Status is OfferStatuses.AwaitingResponse
                    or OfferStatuses.Accepted))
        {
            throw new InvalidOperationException(
                "Multiple active offer versions detected.");
        }

        if (version.Status is
            OfferStatuses.Expired or
            OfferStatuses.Withdrawn or
            OfferStatuses.Declined or
            OfferStatuses.Superseded)
        {
            if (application.Stage ==
                ApplicationStatuses.OfferAccepted)
            {
                throw new InvalidOperationException(
                    "Accepted application has no accepted offer.");
            }

            return;
        }

        var previousStatus = version.Status;

        if (previousStatus is not (
            OfferStatuses.AwaitingResponse or
            OfferStatuses.Accepted))
        {
            throw new InvalidOperationException(
                "Unexpected offer status.");
        }

        var accepted =
            previousStatus == OfferStatuses.Accepted;

        if ((accepted &&
             application.Stage !=
                ApplicationStatuses.OfferAccepted) ||
            (!accepted &&
             application.Stage !=
                ApplicationStatuses.OfferSent))
        {
            throw new InvalidOperationException(
                "Application and offer states are inconsistent.");
        }

        var response = await _db.OfferResponses
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.OfferVersionId == version.Id,
                cancellationToken);

        if ((accepted &&
             (response is null ||
              response.CandidateUserId != actorUserId ||
              response.Decision !=
                OfferResponseDecisions.Accept ||
              !response.AcknowledgedTerms)) ||
            (!accepted && response is not null))
        {
            throw new InvalidOperationException(
                "Offer response history is inconsistent.");
        }

        var history = await _db.OfferLifecycleEvents
            .AsNoTracking()
            .Where(x => x.OfferVersionId == version.Id)
            .OrderBy(x => x.Sequence)
            .ToListAsync(cancellationToken);

        if (history.Count != (accepted ? 2 : 1) ||
            history.Where((x, index) =>
                x.Sequence != index + 1 ||
                x.CreatedAtUtc > now).Any() ||
            history[0].Action !=
                OfferLifecycleActions.Issued ||
            history[0].NewStatus !=
                OfferStatuses.AwaitingResponse ||
            history[^1].NewStatus != previousStatus ||
            version.IssuedAtUtc > now ||
            (accepted &&
             history[^1].Action !=
                OfferLifecycleActions.Accepted))
        {
            throw new InvalidOperationException(
                "Offer lifecycle history is inconsistent.");
        }

        version.Status =
            OfferStatuses.ApplicationWithdrawn;

        version.StatusChangedAtUtc = now;

        offer.UpdatedAtUtc = now;

        _db.Entry(offer)
            .Property(x => x.UpdatedAtUtc)
            .IsModified = true;

        _db.OfferLifecycleEvents.Add(
            new OfferLifecycleEvent
            {
                OfferVersionId = version.Id,
                Sequence = history.Count + 1,
                Action = OfferLifecycleActions
                    .InvalidatedByApplicationWithdrawal,
                PreviousStatus = previousStatus,
                NewStatus =
                    OfferStatuses.ApplicationWithdrawn,
                ActorUserId = actorUserId,
                ActorRole = AppRoles.Candidate,
                Reason = "Candidate withdrew the application.",
                CreatedAtUtc = now
            });

        _audit.StageEvent(new AuditWriteRequest
        {
            ActorUserId = actorUserId,
            ActorRole = AppRoles.Candidate,
            Module = "Recruitment",
            Action = "OfferInvalidatedByWithdrawal",
            EntityType = "OfferVersion",
            EntityId = version.Id,
            Outcome = "success"
        });

        var issuer = await _db.Users
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.Id == version.IssuedByUserId,
                cancellationToken);

        if (issuer is not null &&
            issuer.IsActive &&
            issuer.EmailConfirmed &&
            !await _users.IsLockedOutAsync(issuer))
        {
            var roles = await _users.GetRolesAsync(issuer);

            if (roles.Count == 1 &&
                roles[0] == AppRoles.HRManager)
            {
                _db.Notifications.Add(new Notification
                {
                    RecipientUserId = issuer.Id,
                    Type = "OfferInvalidatedForHr",
                    Title = "Employment offer invalidated",
                    Message = "A Candidate withdrew an application. The associated offer is no longer active.",
                    TargetType = "OfferVersion",
                    TargetId = version.Id,
                    IsRead = false,
                    CreatedAtUtc = now
                });
            }
        }

        // No SaveChanges or Commit here.
        // The existing application withdrawal transaction
        // owns persistence and rollback.
    }
}
