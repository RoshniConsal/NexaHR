using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Interviews;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Interviews;

public sealed partial class InterviewService
{
    private static InterviewScheduleItem MapSchedule(
        InterviewRound round,
        CandidateApplication application,
        string jobTitle)
    {
        return new InterviewScheduleItem(
            round.Id,
            application.Id,
            application.VacancyId,
            jobTitle,
            round.RoundNumber,
            round.Label,
            AsUtc(round.StartsAtUtc),
            AsUtc(round.EndsAtUtc),
            round.Mode,
            round.Location,
            round.Status);
    }

    private async Task<InterviewFeedbackResponse>
        MapFeedbackAsync(
            InterviewFeedback feedback,
            CancellationToken cancellationToken)
    {
        var ratings = await _db.InterviewRatings
            .AsNoTracking()
            .Where(x =>
                x.InterviewFeedbackId == feedback.Id)
            .OrderBy(x => x.CriterionLabel)
            .ThenBy(x => x.Id)
            .Select(x => new InterviewRatingResponse(
                x.VacancyCriterionId,
                x.CriterionLabel,
                x.Rating,
                x.EvidenceComment))
            .ToListAsync(cancellationToken);

        return new InterviewFeedbackResponse(
            feedback.Id,
            feedback.Version,
            feedback.Recommendation,
            feedback.Summary,
            feedback.ReviewerUserId,
            AsUtc(feedback.CreatedAtUtc),
            ratings);
    }

    // API-097
    public async Task<
        InterviewOperationResult<InterviewListResponse>>
        GetInterviewsAsync(
            Guid actorUserId,
            InterviewListQuery query,
            CancellationToken cancellationToken = default)
    {
        var role = await GetActorRoleAsync(actorUserId);

        if (!CanRead(role))
        {
            return Fail<InterviewListResponse>(
                "Forbidden",
                "Interview access is not permitted.");
        }

        if (!ValidPage(query.Page, query.PageSize))
        {
            return Fail<InterviewListResponse>(
                "ValidationError",
                "Invalid pagination.");
        }

        if (!string.IsNullOrWhiteSpace(query.Status) &&
            !IsValidStatus(query.Status))
        {
            return Fail<InterviewListResponse>(
                "ValidationError",
                "Invalid interview status.");
        }

        if (query.FromUtc.HasValue &&
            query.ToUtc.HasValue &&
            query.FromUtc.Value >= query.ToUtc.Value)
        {
            return Fail<InterviewListResponse>(
                "ValidationError",
                "Invalid date range.");
        }

        var applications =
            VisibleApplications(actorUserId, role);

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

        var rounds = VisibleInterviews(actorUserId, role);

        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            rounds = rounds.Where(x =>
                x.Status == query.Status);
        }

        if (query.FromUtc.HasValue)
        {
            var from = query.FromUtc.Value.UtcDateTime;

            rounds = rounds.Where(x =>
                x.EndsAtUtc > from);
        }

        if (query.ToUtc.HasValue)
        {
            var to = query.ToUtc.Value.UtcDateTime;

            rounds = rounds.Where(x =>
                x.StartsAtUtc < to);
        }

        var resultQuery =
            from round in rounds
            join application in applications
                on round.ApplicationId equals application.Id
            join revision in _db.VacancyRevisions.AsNoTracking()
                on application.VacancyRevisionId equals revision.Id
            select new
            {
                Round = round,
                Application = application,
                JobTitle = revision.Title
            };

        var total = await resultQuery.CountAsync(
            cancellationToken);

        var rows = await resultQuery
            .OrderBy(x => x.Round.StartsAtUtc)
            .ThenBy(x => x.Round.Id)
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .ToListAsync(cancellationToken);

        var items = rows.Select(x =>
            MapSchedule(
                x.Round,
                x.Application,
                x.JobTitle))
            .ToList();

        return Ok(new InterviewListResponse(
            items,
            query.Page,
            query.PageSize,
            total));
    }

    // API-099
    public async Task<
        InterviewOperationResult<InterviewDetailsResponse>>
        GetInterviewAsync(
            Guid actorUserId,
            Guid interviewId,
            CancellationToken cancellationToken = default)
    {
        var role = await GetActorRoleAsync(actorUserId);

        if (!CanRead(role))
        {
            return Fail<InterviewDetailsResponse>(
                "Forbidden",
                "Interview access is not permitted.");
        }

        var row = await (
            from round in VisibleInterviews(actorUserId, role)
            join application in VisibleApplications(actorUserId, role)
                on round.ApplicationId equals application.Id
            join revision in _db.VacancyRevisions.AsNoTracking()
                on application.VacancyRevisionId equals revision.Id
            where round.Id == interviewId
            select new
            {
                Round = round,
                Application = application,
                JobTitle = revision.Title
            })
            .SingleOrDefaultAsync(cancellationToken);

        if (row is null)
        {
            return Fail<InterviewDetailsResponse>(
                "NotFound",
                "Interview not found.");
        }

        InterviewHrDetails? hrDetails = null;

        if (CanManage(role))
        {
            var candidateName = await _db.Users
                .AsNoTracking()
                .Where(x =>
                    x.Id == row.Application.CandidateUserId)
                .Select(x => x.FullName)
                .SingleOrDefaultAsync(cancellationToken);

            var criteria = await _db.VacancyCriteria
                .AsNoTracking()
                .Where(x =>
                    x.VacancyRevisionId ==
                    row.Application.VacancyRevisionId &&
                    x.Kind == VacancyCriterionKinds.InterviewCriterion)
                .OrderBy(x => x.Label)
                .ThenBy(x => x.Id)
                .Select(x =>
                    new InterviewCriterionResponse(
                        x.Id,
                        x.Label))
                .ToListAsync(cancellationToken);

            InterviewFeedbackResponse? currentFeedback = null;

            if (row.Round.CurrentFeedbackVersion > 0)
            {
                var feedback = await _db.InterviewFeedbacks
                    .AsNoTracking()
                    .SingleOrDefaultAsync(x =>
                        x.InterviewRoundId == row.Round.Id &&
                        x.Version ==
                            row.Round.CurrentFeedbackVersion,
                        cancellationToken);

                if (feedback is null)
                {
                    return Fail<InterviewDetailsResponse>(
                        "Conflict",
                        "Interview feedback state is inconsistent.");
                }

                currentFeedback = await MapFeedbackAsync(
                    feedback,
                    cancellationToken);
            }

            hrDetails = new InterviewHrDetails(
                row.Application.CandidateUserId,
                candidateName ?? string.Empty,
                row.Round.Interviewers,
                row.Round.CurrentFeedbackVersion,
                criteria,
                currentFeedback,
                Convert.ToBase64String(row.Round.RowVersion),
                Convert.ToBase64String(
                    row.Application.RowVersion));
        }

        return Ok(new InterviewDetailsResponse(
            MapSchedule(
                row.Round,
                row.Application,
                row.JobTitle),
            AsUtc(row.Round.CreatedAtUtc),
            AsNullableUtc(row.Round.CompletedAtUtc),
            AsNullableUtc(row.Round.CancelledAtUtc),
            hrDetails));
    }

    // API-104
    public async Task<
        InterviewOperationResult<InterviewHistoryResponse>>
        GetInterviewHistoryAsync(
            Guid actorUserId,
            Guid interviewId,
            CancellationToken cancellationToken = default)
    {
        var role = await GetActorRoleAsync(actorUserId);

        if (!CanRead(role))
        {
            return Fail<InterviewHistoryResponse>(
                "Forbidden",
                "Interview access is not permitted.");
        }

        var exists = await VisibleInterviews(
                actorUserId,
                role)
            .AnyAsync(
                x => x.Id == interviewId,
                cancellationToken);

        if (!exists)
        {
            return Fail<InterviewHistoryResponse>(
                "NotFound",
                "Interview not found.");
        }

        var isHr = CanManage(role);

        var history = await _db.InterviewScheduleHistories
            .AsNoTracking()
            .Where(x =>
                x.InterviewRoundId == interviewId)
            .OrderBy(x => x.Sequence)
            .ToListAsync(cancellationToken);

        var scheduleHistory = history.Select(x =>
            new InterviewScheduleHistoryItem(
                x.Id,
                x.Sequence,
                x.Action,
                AsNullableUtc(x.PreviousStartsAtUtc),
                AsNullableUtc(x.PreviousEndsAtUtc),
                x.PreviousMode,
                isHr ? x.PreviousLocation : null,
                AsNullableUtc(x.NewStartsAtUtc),
                AsNullableUtc(x.NewEndsAtUtc),
                x.NewMode,
                isHr ? x.NewLocation : null,
                isHr ? x.Reason : null,
                isHr ? x.ActorUserId : (Guid?)null,
                AsUtc(x.CreatedAtUtc)))
            .ToList();

        List<InterviewFeedbackResponse>? feedbackHistory = null;

        if (isHr)
        {
            feedbackHistory = [];

            var feedbackVersions =
                await _db.InterviewFeedbacks
                    .AsNoTracking()
                    .Where(x =>
                        x.InterviewRoundId == interviewId)
                    .OrderByDescending(x => x.Version)
                    .ToListAsync(cancellationToken);

            foreach (var feedback in feedbackVersions)
            {
                feedbackHistory.Add(
                    await MapFeedbackAsync(
                        feedback,
                        cancellationToken));
            }
        }

        return Ok(new InterviewHistoryResponse(
            interviewId,
            scheduleHistory,
            feedbackHistory));
    }
}
