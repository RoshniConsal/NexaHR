using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Interviews;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Interviews;

public sealed partial class InterviewService
{
    // API-102
    public Task<InterviewOperationResult<InterviewDetailsResponse>>
        SaveFeedbackAsync(
            Guid actorUserId,
            Guid interviewId,
            SaveInterviewFeedbackRequest request,
            CancellationToken cancellationToken = default)
    {
        return UpdateInterviewEvaluationAsync(
            actorUserId,
            interviewId,
            request.RowVersion,
            request,
            null,
            cancellationToken);
    }

    // API-103
    public Task<InterviewOperationResult<InterviewDetailsResponse>>
        CompleteInterviewAsync(
            Guid actorUserId,
            Guid interviewId,
            CompleteInterviewRequest request,
            CancellationToken cancellationToken = default)
    {
        return UpdateInterviewEvaluationAsync(
            actorUserId,
            interviewId,
            request.RowVersion,
            null,
            request.FeedbackVersion,
            cancellationToken);
    }

    private async Task<
        InterviewOperationResult<InterviewDetailsResponse>>
        UpdateInterviewEvaluationAsync(
            Guid actorUserId,
            Guid interviewId,
            string rowVersion,
            SaveInterviewFeedbackRequest? request,
            int? completionVersion,
            CancellationToken cancellationToken)
    {
        var role = await GetActorRoleAsync(actorUserId);

        if (!CanManage(role))
        {
            return Fail<InterviewDetailsResponse>(
                "Forbidden",
                "Only HR can record interview evaluations.");
        }

        if (!TryParseRowVersion(
                rowVersion,
                out var expectedVersion))
        {
            return Fail<InterviewDetailsResponse>(
                "ValidationError",
                "Invalid interview row version.");
        }

        if (request is not null)
        {
            if (!InterviewRecommendations.IsValid(
                    request.Recommendation))
            {
                return Fail<InterviewDetailsResponse>(
                    "ValidationError",
                    "Invalid interview recommendation.");
            }

            if ((request.Summary?.Trim().Length ?? 0)
                is < 1 or > 5000)
            {
                return Fail<InterviewDetailsResponse>(
                    "ValidationError",
                    "A valid feedback summary is required.");
            }

            if (request.Ratings is null ||
                request.Ratings.Count is < 1 or > 100 ||
                request.Ratings.Any(x =>
                    x is null ||
                    x.VacancyCriterionId == Guid.Empty ||
                    x.Rating is < 1 or > 5 ||
                    (x.EvidenceComment?.Trim().Length ?? 0)
                        is < 1 or > 2000))
            {
                return Fail<InterviewDetailsResponse>(
                    "ValidationError",
                    "Every rating requires a criterion, score from 1 to 5 and evidence.");
            }

            if (request.Ratings
                    .Select(x => x.VacancyCriterionId)
                    .Distinct()
                    .Count() != request.Ratings.Count)
            {
                return Fail<InterviewDetailsResponse>(
                    "ValidationError",
                    "Duplicate criterion ratings are not permitted.");
            }
        }
        else if (!completionVersion.HasValue ||
                 completionVersion.Value < 1)
        {
            return Fail<InterviewDetailsResponse>(
                "ValidationError",
                "A valid feedback version is required.");
        }

        try
        {
            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable,
                    cancellationToken);

            var round = await _db.InterviewRounds
                .SingleOrDefaultAsync(
                    x => x.Id == interviewId,
                    cancellationToken);

            if (round is null)
            {
                return Fail<InterviewDetailsResponse>(
                    "NotFound",
                    "Interview not found.");
            }

            if (!round.RowVersion.SequenceEqual(
                    expectedVersion))
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Interview has changed. Reload and retry.");
            }

            if (round.Status != InterviewStatuses.Scheduled)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Only scheduled rounds can be evaluated or completed.");
            }

            var application =
                await _db.CandidateApplications
                    .SingleOrDefaultAsync(
                        x => x.Id == round.ApplicationId,
                        cancellationToken);

            if (application is null ||
                application.Stage != ApplicationStatuses.Interview)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Application is not in the interview stage.");
            }

            var latestStageEvent =
                await _db.ApplicationStageEvents
                    .AsNoTracking()
                    .Where(x =>
                        x.ApplicationId == application.Id)
                    .OrderByDescending(x => x.AtUtc)
                    .ThenByDescending(x => x.Id)
                    .FirstOrDefaultAsync(cancellationToken);

            if (latestStageEvent is null ||
                latestStageEvent.ToStage != application.Stage)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Application stage history is inconsistent.");
            }

            var latestSchedule =
                await _db.InterviewScheduleHistories
                    .AsNoTracking()
                    .Where(x =>
                        x.InterviewRoundId == round.Id)
                    .OrderByDescending(x => x.Sequence)
                    .FirstOrDefaultAsync(cancellationToken);

            if (latestSchedule is null ||
                latestSchedule.Action is not (
                    InterviewScheduleActions.Scheduled or
                    InterviewScheduleActions.Rescheduled) ||
                latestSchedule.NewStartsAtUtc != round.StartsAtUtc ||
                latestSchedule.NewEndsAtUtc != round.EndsAtUtc ||
                latestSchedule.NewMode != round.Mode ||
                latestSchedule.NewLocation != round.Location)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Interview schedule history is inconsistent.");
            }

            var now = DateTime.UtcNow;

            if (now < round.EndsAtUtc)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Evaluation is available after the scheduled interview ends.");
            }

            if (now < latestSchedule.CreatedAtUtc ||
                now < latestStageEvent.AtUtc ||
                now < round.CreatedAtUtc ||
                round.EndsAtUtc <= round.StartsAtUtc)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Interview timestamps are inconsistent.");
            }

            var revisionExists =
                await _db.VacancyRevisions.AnyAsync(
                    x => x.Id == application.VacancyRevisionId &&
                         x.VacancyId == application.VacancyId,
                    cancellationToken);

            if (!revisionExists)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Application vacancy revision is invalid.");
            }

            var criteria = await _db.VacancyCriteria
                .AsNoTracking()
                .Where(x =>
                    x.VacancyRevisionId ==
                    application.VacancyRevisionId &&
                    x.Kind == VacancyCriterionKinds.InterviewCriterion)
                .ToDictionaryAsync(
                    x => x.Id,
                    cancellationToken);

            if (criteria.Count is < 1 or > 100)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "The vacancy does not have a supported interview scorecard.");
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
                feedbackVersions.Where(
                    (x, index) => x.Version != index + 1)
                    .Any())
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Interview feedback history is inconsistent.");
            }

            if (feedbackVersions.Any(x =>
                    x.CreatedAtUtc < round.EndsAtUtc ||
                    x.CreatedAtUtc > now))
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Interview feedback timestamps are inconsistent.");
            }

            string action;

            if (request is not null)
            {
                var submittedRatings = request.Ratings;

                if (submittedRatings is null)
                {
                    return Fail<InterviewDetailsResponse>(
                        "ValidationError",
                        "Interview ratings are required.");
                }

                var submittedIds = submittedRatings
                    .Select(x => x.VacancyCriterionId)
                    .ToHashSet();

                if (!submittedIds.SetEquals(criteria.Keys))
                {
                    return Fail<InterviewDetailsResponse>(
                        "ValidationError",
                        "Ratings must cover exactly the criteria of the application vacancy revision.");
                }

                if (round.CurrentFeedbackVersion == int.MaxValue)
                {
                    return Fail<InterviewDetailsResponse>(
                        "Conflict",
                        "Feedback version limit reached.");
                }

                var summary = request.Summary?.Trim();

                if (string.IsNullOrWhiteSpace(summary) ||
                    summary.Length > 5000)
                {
                    return Fail<InterviewDetailsResponse>(
                        "ValidationError",
                        "A valid feedback summary is required.");
                }

                var feedback = new InterviewFeedback
                {
                    InterviewRoundId = round.Id,
                    Version = round.CurrentFeedbackVersion + 1,
                    Recommendation = request.Recommendation,
                    Summary = summary,
                    ReviewerUserId = actorUserId,
                    CreatedAtUtc = now
                };

                _db.InterviewFeedbacks.Add(feedback);

                foreach (var rating in submittedRatings)
                {
                    var criterion =
                        criteria[rating.VacancyCriterionId];

                    _db.InterviewRatings.Add(
                        new InterviewRating
                        {
                            InterviewFeedbackId = feedback.Id,
                            VacancyCriterionId = criterion.Id,
                            CriterionLabel = criterion.Label,
                            Rating = rating.Rating,
                            EvidenceComment =
                                rating.EvidenceComment.Trim()
                        });
                }

                round.CurrentFeedbackVersion =
                    feedback.Version;

                action = "InterviewFeedbackSaved";
            }
            else
            {
                if (!completionVersion.HasValue ||
                    round.CurrentFeedbackVersion < 1 ||
                    round.CurrentFeedbackVersion !=
                        completionVersion.GetValueOrDefault())
                {
                    return Fail<InterviewDetailsResponse>(
                        "Conflict",
                        "Completion requires the current feedback version.");
                }

                var feedback =
                    feedbackVersions.LastOrDefault();

                if (feedback is null ||
                    !InterviewRecommendations.IsValid(
                        feedback.Recommendation) ||
                    string.IsNullOrWhiteSpace(
                        feedback.Summary))
                {
                    return Fail<InterviewDetailsResponse>(
                        "Conflict",
                        "Valid interview feedback is required.");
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
                    return Fail<InterviewDetailsResponse>(
                        "Conflict",
                        "Interview scorecard is incomplete or invalid.");
                }

                // This explicit HR action records completion.
                // Elapsed time alone never completes a round.
                round.Status = InterviewStatuses.Completed;
                round.CompletedByUserId = actorUserId;
                round.CompletedAtUtc = now;

                action = "InterviewCompleted";

                StageInterviewNotification(
                    application.CandidateUserId,
                    round.Id,
                    action,
                    "Interview completed",
                    "Your interview has been marked as completed.",
                    now);
            }

            _db.Entry(round)
                .Property(x => x.RowVersion)
                .OriginalValue = expectedVersion;

            round.UpdatedByUserId = actorUserId;
            round.UpdatedAtUtc = now;

            var previousApplicationVersion =
                application.RowVersion.ToArray();

            application.UpdatedAtUtc = now;

            _db.Entry(application)
                .Property(x => x.UpdatedAtUtc)
                .IsModified = true;

            StageInterviewAudit(
                actorUserId,
                action,
                round.Id);

            await _db.SaveChangesAsync(cancellationToken);

            if (round.RowVersion.Length != 8 ||
                round.RowVersion.SequenceEqual(
                    expectedVersion) ||
                application.RowVersion.Length != 8 ||
                application.RowVersion.SequenceEqual(
                    previousApplicationVersion))
            {
                throw new InvalidOperationException(
                    "Evaluation concurrency tokens did not advance.");
            }

            await transaction.CommitAsync(
                CancellationToken.None);
        }
        catch (DbUpdateConcurrencyException)
        {
            _db.ChangeTracker.Clear();

            return Fail<InterviewDetailsResponse>(
                "Conflict",
                "Interview evaluation was changed by another request.");
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is SqlException sql &&
                  sql.Number is 2601 or 2627 or 1205)
        {
            _db.ChangeTracker.Clear();

            return Fail<InterviewDetailsResponse>(
                "Conflict",
                "Concurrent evaluation conflict. Reload and retry.");
        }
        catch (SqlException ex)
            when (ex.Number == 1205)
        {
            _db.ChangeTracker.Clear();

            return Fail<InterviewDetailsResponse>(
                "Conflict",
                "Concurrent evaluation conflict. Reload and retry.");
        }

        return await GetInterviewAsync(
            actorUserId,
            interviewId,
            cancellationToken);
    }
}
