using NexaHR.Application.DTOs.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Offers;

public sealed partial class OfferService
{
    private void StageOfferAudit(
        Guid? actorUserId,
        string actorRole,
        string action,
        Guid offerVersionId)
    {
        if (_db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Offer audit requires a transaction.");
        }

        _audit.StageEvent(new AuditWriteRequest
        {
            ActorUserId = actorUserId,
            ActorRole = actorRole,
            Module = "Recruitment",
            Action = action,
            EntityType = "OfferVersion",
            EntityId = offerVersionId,
            Outcome = "success"
        });
    }

    private void StageOfferNotification(
        Guid recipientUserId,
        Guid offerVersionId,
        string type,
        string title,
        string message,
        DateTime now)
    {
        if (_db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Offer notification requires a transaction.");
        }

        _db.Notifications.Add(new Notification
        {
            RecipientUserId = recipientUserId,
            Type = type,
            Title = title,
            Message = message,
            TargetType = "OfferVersion",
            TargetId = offerVersionId,
            IsRead = false,
            CreatedAtUtc = now
        });
    }

    private async Task StageResponsibleHrNotificationAsync(
        OfferVersion version,
        string type,
        string title,
        string message,
        DateTime now,
        CancellationToken cancellationToken)
    {
        var role = await GetActorRoleAsync(
            version.IssuedByUserId,
            cancellationToken);

        if (role != AppRoles.HRManager)
        {
            return;
        }

        StageOfferNotification(
            version.IssuedByUserId,
            version.Id,
            type,
            title,
            message,
            now);
    }
}
