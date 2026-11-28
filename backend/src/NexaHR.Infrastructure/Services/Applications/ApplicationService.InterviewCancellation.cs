using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Applications;

public sealed partial class ApplicationService
{
    private async Task<
        List<(InterviewRound Round, byte[] PreviousVersion)>>
        StageInterviewWithdrawalCancellationAsync(
            Guid applicationId,
            Guid candidateUserId,
            DateTime now,
            CancellationToken cancellationToken)
    {
        if (_db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Interview cancellation requires an active transaction.");
        }

        var rounds = await _db.InterviewRounds
            .AsTracking()
            .Where(x => x.ApplicationId == applicationId)
            .OrderBy(x => x.RoundNumber)
            .ToListAsync(cancellationToken);

        var cancelled =
            new List<(InterviewRound Round, byte[] PreviousVersion)>();

        foreach (var round in rounds)
        {
            cancellationToken.ThrowIfCancellationRequested();

            // Completed and already cancelled rounds are retained.
            if (round.Status is
                InterviewStatuses.Completed or
                InterviewStatuses.Cancelled)
            {
                continue;
            }

            if (round.Status != InterviewStatuses.Scheduled ||
                round.RowVersion.Length != 8 ||
                round.CompletedAtUtc.HasValue ||
                round.CompletedByUserId.HasValue ||
                round.CancelledAtUtc.HasValue ||
                round.CancelledByUserId.HasValue ||
                round.EndsAtUtc <= round.StartsAtUtc ||
                now < round.CreatedAtUtc ||
                (round.UpdatedAtUtc.HasValue &&
                 now < round.UpdatedAtUtc.Value))
            {
                throw new InvalidOperationException(
                    "Interview state could not be verified.");
            }

            var latestHistory =
                await _db.InterviewScheduleHistories
                    .AsNoTracking()
                    .Where(x => x.InterviewRoundId == round.Id)
                    .OrderByDescending(x => x.Sequence)
                    .FirstOrDefaultAsync(cancellationToken);

            if (latestHistory is null ||
                latestHistory.Sequence < 1 ||
                latestHistory.Sequence == int.MaxValue ||
                latestHistory.Action is not
                    (InterviewScheduleActions.Scheduled or
                     InterviewScheduleActions.Rescheduled) ||
                latestHistory.NewStartsAtUtc != round.StartsAtUtc ||
                latestHistory.NewEndsAtUtc != round.EndsAtUtc ||
                latestHistory.NewMode != round.Mode ||
                latestHistory.NewLocation != round.Location ||
                now < latestHistory.CreatedAtUtc)
            {
                throw new InvalidOperationException(
                    "Interview schedule history could not be verified.");
            }

            var previousVersion = round.RowVersion.ToArray();

            _db.Entry(round)
                .Property(x => x.RowVersion)
                .OriginalValue = previousVersion;

            _db.InterviewScheduleHistories.Add(
                new InterviewScheduleHistory
                {
                    InterviewRoundId = round.Id,
                    Sequence = latestHistory.Sequence + 1,
                    Action = InterviewScheduleActions.Cancelled,
                    PreviousStartsAtUtc = round.StartsAtUtc,
                    PreviousEndsAtUtc = round.EndsAtUtc,
                    PreviousMode = round.Mode,
                    PreviousLocation = round.Location,
                    NewStartsAtUtc = null,
                    NewEndsAtUtc = null,
                    NewMode = null,
                    NewLocation = null,
                    Reason = "Candidate withdrew the application.",
                    ActorUserId = candidateUserId,
                    CreatedAtUtc = now
                });

            round.Status = InterviewStatuses.Cancelled;
            round.CancelledByUserId = candidateUserId;
            round.CancelledAtUtc = now;
            round.UpdatedByUserId = candidateUserId;
            round.UpdatedAtUtc = now;

            _audit.StageEvent(new AuditWriteRequest
            {
                ActorUserId = candidateUserId,
                ActorRole = AppRoles.Candidate,
                Module = "Recruitment",
                Action = "InterviewCancelledByWithdrawal",
                EntityType = "InterviewRound",
                EntityId = round.Id,
                Outcome = "success"
            });

            _db.Notifications.Add(new Notification
            {
                RecipientUserId = candidateUserId,
                Type = "InterviewCancelled",
                Title = "Interview cancelled",
                Message =
                    "Your interview was cancelled because you withdrew the application.",
                TargetType = "InterviewRound",
                TargetId = round.Id,
                IsRead = false,
                CreatedAtUtc = now
            });

            var responsibleHr = await _db.Users
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.Id == round.CreatedByUserId,
                    cancellationToken);

            if (responsibleHr is not null &&
                responsibleHr.IsActive &&
                responsibleHr.EmailConfirmed &&
                !await _users.IsLockedOutAsync(responsibleHr))
            {
                var hrRoles =
                    await _users.GetRolesAsync(responsibleHr);

                if (hrRoles.Count == 1 &&
                    hrRoles[0] == AppRoles.HRManager)
                {
                    _db.Notifications.Add(new Notification
                    {
                        RecipientUserId = responsibleHr.Id,
                        Type = "InterviewCancelledForHr",
                        Title = "Interview cancelled",
                        Message =
                            "An interview you scheduled was cancelled because the candidate withdrew the application.",
                        TargetType = "InterviewRound",
                        TargetId = round.Id,
                        IsRead = false,
                        CreatedAtUtc = now
                    });
                }
            }

            cancelled.Add((round, previousVersion));
        }

        // The existing withdrawal operation owns SaveChanges
        // and transaction commit. Feedback is never deleted.
        return cancelled;
    }
}
