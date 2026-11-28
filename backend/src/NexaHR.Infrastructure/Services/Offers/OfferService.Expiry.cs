using System.Data;
using Microsoft.EntityFrameworkCore;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Offers;

public sealed partial class OfferService
{
    public async Task<List<Guid>> GetDueOfferVersionIdsAsync(
        CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;

        return await _db.OfferVersions
            .AsNoTracking()
            .Where(x =>
                x.Status == OfferStatuses.AwaitingResponse &&
                x.ResponseDeadlineUtc <= now)
            .OrderBy(x => x.ResponseDeadlineUtc)
            .ThenBy(x => x.Id)
            .Select(x => x.Id)
            .Take(100)
            .ToListAsync(cancellationToken);
    }

    public async Task<bool> ExpireOfferVersionAsync(
        Guid offerVersionId,
        CancellationToken cancellationToken = default)
    {
        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        var version = await _db.OfferVersions
            .SingleOrDefaultAsync(
                x => x.Id == offerVersionId,
                cancellationToken);

        var now = DateTime.UtcNow;

        if (version is null ||
            version.Status != OfferStatuses.AwaitingResponse ||
            version.ResponseDeadlineUtc > now)
        {
            return false;
        }

        var offer = await _db.Offers
            .SingleOrDefaultAsync(
                x => x.Id == version.OfferId,
                cancellationToken);

        if (offer is null ||
            offer.CurrentVersion != version.Version)
        {
            throw new InvalidOperationException(
                "Invalid current offer version.");
        }

        var application =
            await _db.CandidateApplications
                .SingleOrDefaultAsync(
                    x => x.Id == offer.ApplicationId,
                    cancellationToken);

        if (application is null ||
            application.Stage != ApplicationStatuses.OfferSent ||
            application.VacancyRevisionId !=
                version.VacancyRevisionId ||
            !await HasConsistentApplicationStageAsync(
                application,
                now,
                cancellationToken))
        {
            throw new InvalidOperationException(
                "Invalid application state for offer expiry.");
        }

        if (await _db.OfferResponses.AnyAsync(
                x => x.OfferVersionId == version.Id,
                cancellationToken))
        {
            throw new InvalidOperationException(
                "An answered offer cannot expire.");
        }

        var history = await _db.OfferLifecycleEvents
            .AsNoTracking()
            .Where(x => x.OfferVersionId == version.Id)
            .OrderBy(x => x.Sequence)
            .ToListAsync(cancellationToken);

        if (history.Count != 1 ||
            history[0].Sequence != 1 ||
            history[0].Action != OfferLifecycleActions.Issued ||
            history[0].NewStatus != OfferStatuses.AwaitingResponse ||
            history[0].CreatedAtUtc > now ||
            version.IssuedAtUtc > now)
        {
            throw new InvalidOperationException(
                "Invalid offer lifecycle history.");
        }

        now = DateTime.UtcNow;

        if (version.ResponseDeadlineUtc > now)
        {
            return false;
        }

        version.Status = OfferStatuses.Expired;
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
                Action = OfferLifecycleActions.Expired,
                PreviousStatus =
                    OfferStatuses.AwaitingResponse,
                NewStatus = OfferStatuses.Expired,
                ActorRole = "System",
                CreatedAtUtc = now
            });

        StageOfferAudit(
            null,
            "System",
            "OfferExpired",
            version.Id);

        StageOfferNotification(
            application.CandidateUserId,
            version.Id,
            "OfferExpired",
            "Employment offer expired",
            "An employment offer response deadline has elapsed.",
            now);

        await StageResponsibleHrNotificationAsync(
            version,
            "OfferExpiredForHr",
            "Employment offer expired",
            "An employment offer requires follow-up.",
            now,
            cancellationToken);

        await _db.SaveChangesAsync(cancellationToken);

        await transaction.CommitAsync(
            CancellationToken.None);

        return true;
    }
}
