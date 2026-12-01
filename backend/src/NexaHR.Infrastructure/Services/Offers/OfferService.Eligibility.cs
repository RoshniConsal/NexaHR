using Microsoft.EntityFrameworkCore;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Offers;

public sealed partial class OfferService
{
    private async Task<string?> ValidateInterviewGateAsync(
        CandidateApplication application,
        DateTime now,
        CancellationToken cancellationToken)
    {
        // Eligibility must be checked inside the same
        // transaction that issues the offer.
        if (_db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Offer eligibility requires a transaction.");
        }

        var rounds = await _db.InterviewRounds
            .AsNoTracking()
            .Where(x => x.ApplicationId == application.Id)
            .OrderBy(x => x.RoundNumber)
            .ToListAsync(cancellationToken);

        if (rounds.Count == 0)
        {
            return "At least one completed interview is required.";
        }

        if (rounds.Any(x =>
            x.Status != InterviewStatuses.Scheduled &&
            x.Status != InterviewStatuses.Completed &&
            x.Status != InterviewStatuses.Cancelled))
        {
            return "Interview status is invalid.";
        }

        var requiredRounds = rounds
            .Where(x =>
                x.Status != InterviewStatuses.Cancelled)
            .ToList();

        if (requiredRounds.Count == 0)
        {
            return "At least one non-cancelled completed interview is required.";
        }

        if (requiredRounds.Any(x =>
            x.Status != InterviewStatuses.Completed))
        {
            return "All non-cancelled interview rounds must be completed.";
        }

        var revisionExists =
            await _db.VacancyRevisions
                .AsNoTracking()
                .AnyAsync(x =>
                    x.Id == application.VacancyRevisionId &&
                    x.VacancyId == application.VacancyId,
                    cancellationToken);

        if (!revisionExists)
        {
            return "Application vacancy revision is invalid.";
        }

        var criteria = await _db.VacancyCriteria
            .AsNoTracking()
            .Where(x =>
                x.VacancyRevisionId ==
                    application.VacancyRevisionId &&
                x.Kind ==
                    VacancyCriterionKinds.InterviewCriterion)
            .ToDictionaryAsync(
                x => x.Id,
                cancellationToken);

        if (criteria.Count is < 1 or > 100)
        {
            return "Valid vacancy interview criteria are required.";
        }

        foreach (var round in requiredRounds)
        {
            if (!round.CompletedAtUtc.HasValue ||
                !round.CompletedByUserId.HasValue ||
                round.CompletedByUserId == Guid.Empty ||
                round.CompletedAtUtc.Value > now ||
                round.CompletedAtUtc.Value < round.EndsAtUtc ||
                round.EndsAtUtc <= round.StartsAtUtc ||
                round.CancelledAtUtc.HasValue ||
                round.CancelledByUserId.HasValue ||
                round.CurrentFeedbackVersion < 1)
            {
                return "Interview completion evidence is invalid.";
            }

            var scheduleHistory =
                await _db.InterviewScheduleHistories
                    .AsNoTracking()
                    .Where(x =>
                        x.InterviewRoundId == round.Id)
                    .OrderBy(x => x.Sequence)
                    .ToListAsync(cancellationToken);

            if (scheduleHistory.Count == 0 ||
                scheduleHistory.Where((x, index) =>
                    x.Sequence != index + 1).Any() ||
                scheduleHistory[0].Action !=
                    InterviewScheduleActions.Scheduled ||
                scheduleHistory.Any(x =>
                    x.Action == InterviewScheduleActions.Cancelled))
            {
                return "Interview schedule history is inconsistent.";
            }

            var latestSchedule = scheduleHistory[^1];

            if (latestSchedule.Action is not (
                    InterviewScheduleActions.Scheduled or
                    InterviewScheduleActions.Rescheduled) ||
                latestSchedule.NewStartsAtUtc != round.StartsAtUtc ||
                latestSchedule.NewEndsAtUtc != round.EndsAtUtc ||
                latestSchedule.NewMode != round.Mode ||
                latestSchedule.NewLocation != round.Location ||
                latestSchedule.CreatedAtUtc >
                    round.CompletedAtUtc.Value)
            {
                return "Interview schedule evidence is invalid.";
            }

            var feedbackVersions =
                await _db.InterviewFeedbacks
                    .AsNoTracking()
                    .Where(x =>
                        x.InterviewRoundId == round.Id)
                    .OrderBy(x => x.Version)
                    .ToListAsync(cancellationToken);

            if (feedbackVersions.Count !=
                    round.CurrentFeedbackVersion ||
                feedbackVersions.Where((x, index) =>
                    x.Version != index + 1).Any() ||
                feedbackVersions.Any(x =>
                    x.CreatedAtUtc < round.EndsAtUtc ||
                    x.CreatedAtUtc >
                        round.CompletedAtUtc.Value))
            {
                return "Interview feedback history is inconsistent.";
            }

            var feedback = feedbackVersions[^1];

            if (!InterviewRecommendations.IsValid(
                    feedback.Recommendation) ||
                string.IsNullOrWhiteSpace(feedback.Summary) ||
                feedback.ReviewerUserId == Guid.Empty)
            {
                return "Valid interview feedback is required.";
            }

            var ratings = await _db.InterviewRatings
                .AsNoTracking()
                .Where(x =>
                    x.InterviewFeedbackId == feedback.Id)
                .ToListAsync(cancellationToken);

            var ratedIds = ratings
                .Select(x => x.VacancyCriterionId)
                .ToHashSet();

            if (ratings.Count != criteria.Count ||
                !ratedIds.SetEquals(criteria.Keys) ||
                ratings.Any(x =>
                    x.Rating is < 1 or > 5 ||
                    string.IsNullOrWhiteSpace(
                        x.EvidenceComment) ||
                    !criteria.TryGetValue(
                        x.VacancyCriterionId,
                        out var criterion) ||
                    x.CriterionLabel != criterion.Label))
            {
                return "Interview scorecard is incomplete or invalid.";
            }
        }

        return null;
    }

    private async Task<bool> HasConsistentApplicationStageAsync(
        CandidateApplication application,
        DateTime now,
        CancellationToken cancellationToken)
    {
        var latest = await _db.ApplicationStageEvents
            .AsNoTracking()
            .Where(x =>
                x.ApplicationId == application.Id)
            .OrderByDescending(x => x.AtUtc)
            .ThenByDescending(x => x.Id)
            .FirstOrDefaultAsync(cancellationToken);

        return latest is not null &&
            latest.ToStage == application.Stage &&
            latest.AtUtc <= now &&
            application.AppliedAtUtc <= now;
    }
}
