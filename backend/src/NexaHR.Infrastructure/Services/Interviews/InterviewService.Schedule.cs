using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.DTOs.Interviews;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Interviews;

public sealed partial class InterviewService
{
    // API-098
    public async Task<
        InterviewOperationResult<InterviewDetailsResponse>>
        ScheduleInterviewAsync(
            Guid actorUserId,
            Guid applicationId,
            ScheduleInterviewRequest request,
            CancellationToken cancellationToken = default)
    {
        var role = await GetActorRoleAsync(actorUserId);

        if (!CanManage(role))
        {
            return Fail<InterviewDetailsResponse>(
                "Forbidden",
                "Only HR can schedule interviews.");
        }

        var validationError = ValidateSchedule(
            request,
            DateTime.UtcNow);

        if (validationError is not null)
        {
            return Fail<InterviewDetailsResponse>(
                "ValidationError",
                validationError);
        }

        if (request.RoundNumber < 1)
        {
            return Fail<InterviewDetailsResponse>(
                "ValidationError",
                "Round number must be positive.");
        }

        if (!TryParseRowVersion(
                request.ApplicationRowVersion,
                out var expectedVersion))
        {
            return Fail<InterviewDetailsResponse>(
                "ValidationError",
                "Invalid application row version.");
        }

        Guid interviewId;

        try
        {
            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable,
                    cancellationToken);

            var application =
                await _db.CandidateApplications
                    .SingleOrDefaultAsync(
                        x => x.Id == applicationId,
                        cancellationToken);

            if (application is null)
            {
                return Fail<InterviewDetailsResponse>(
                    "NotFound",
                    "Application not found.");
            }

            if (!application.RowVersion.SequenceEqual(
                    expectedVersion))
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Application has changed. Reload and retry.");
            }

            if (!CanScheduleForStage(application.Stage))
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Application is not eligible for interview scheduling.");
            }

            var candidate = await _db.Users
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.Id == application.CandidateUserId,
                    cancellationToken);

            if (candidate is null ||
                !candidate.IsActive ||
                !candidate.EmailConfirmed)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Candidate account is unavailable.");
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

            var interviewCriteriaCount =
                await _db.VacancyCriteria
                    .CountAsync(
                        x => x.VacancyRevisionId ==
                            application.VacancyRevisionId &&
                            x.Kind ==
                                VacancyCriterionKinds.InterviewCriterion,
                        cancellationToken);

            if (interviewCriteriaCount is < 1 or > 100)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "The vacancy does not have a supported interview scorecard.");
            }

            var latestStageEvent =
                await _db.ApplicationStageEvents
                    .AsNoTracking()
                    .Where(x =>
                        x.ApplicationId == applicationId)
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

            var duplicateRound =
                await _db.InterviewRounds.AnyAsync(
                    x => x.ApplicationId == applicationId &&
                         x.RoundNumber == request.RoundNumber,
                    cancellationToken);

            if (duplicateRound)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "This interview round number already exists.");
            }

            var startsAtUtc =
                request.StartsAtUtc!.Value.UtcDateTime;

            var endsAtUtc =
                request.EndsAtUtc!.Value.UtcDateTime;

            if (await HasOverlapAsync(
                    applicationId,
                    startsAtUtc,
                    endsAtUtc,
                    null,
                    cancellationToken))
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Interview overlaps an existing scheduled round.");
            }

            var now = DateTime.UtcNow;

            if (startsAtUtc <= now ||
                now < latestStageEvent.AtUtc ||
                now < application.AppliedAtUtc)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Interview or application timestamps are invalid.");
            }

            var round = new InterviewRound
            {
                ApplicationId = application.Id,
                RoundNumber = request.RoundNumber,
                Label = request.Label.Trim(),
                StartsAtUtc = startsAtUtc,
                EndsAtUtc = endsAtUtc,
                Mode = request.Mode,
                Location = request.Location.Trim(),
                Interviewers = string.IsNullOrWhiteSpace(
                    request.Interviewers)
                    ? null
                    : request.Interviewers.Trim(),
                Status = InterviewStatuses.Scheduled,
                CurrentFeedbackVersion = 0,
                CreatedByUserId = actorUserId,
                CreatedAtUtc = now
            };

            _db.InterviewRounds.Add(round);

            _db.InterviewScheduleHistories.Add(
                new InterviewScheduleHistory
                {
                    InterviewRoundId = round.Id,
                    Sequence = 1,
                    Action = InterviewScheduleActions.Scheduled,
                    NewStartsAtUtc = startsAtUtc,
                    NewEndsAtUtc = endsAtUtc,
                    NewMode = round.Mode,
                    NewLocation = round.Location,
                    ActorUserId = actorUserId,
                    CreatedAtUtc = now
                });

            _db.Entry(application)
                .Property(x => x.RowVersion)
                .OriginalValue = expectedVersion;

            var previousStage = application.Stage;

            application.Stage =
                ApplicationStatuses.Interview;

            application.UpdatedAtUtc = now;

            _db.Entry(application)
                .Property(x => x.UpdatedAtUtc)
                .IsModified = true;

            if (previousStage != application.Stage)
            {
                _db.ApplicationStageEvents.Add(
                    new ApplicationStageEvent
                    {
                        ApplicationId = application.Id,
                        ActorUserId = actorUserId,
                        ActorRole = AppRoles.HRManager,
                        FromStage = previousStage,
                        ToStage = ApplicationStatuses.Interview,
                        Reason = "Interview scheduled.",
                        AtUtc = now
                    });

                _audit.StageEvent(new AuditWriteRequest
                {
                    ActorUserId = actorUserId,
                    ActorRole = AppRoles.HRManager,
                    Module = "Recruitment",
                    Action = "ApplicationStageChanged",
                    EntityType = "CandidateApplication",
                    EntityId = application.Id,
                    Outcome = "success"
                });
            }

            StageInterviewAudit(
                actorUserId,
                "InterviewScheduled",
                round.Id);

            StageInterviewNotification(
                application.CandidateUserId,
                round.Id,
                "InterviewScheduled",
                "Interview scheduled",
                "An interview has been scheduled. Check your current interview details.",
                now);

            await _db.SaveChangesAsync(cancellationToken);

            if (application.RowVersion.Length != 8 ||
                application.RowVersion.SequenceEqual(
                    expectedVersion))
            {
                throw new InvalidOperationException(
                    "Application row version did not advance.");
            }

            interviewId = round.Id;

            await transaction.CommitAsync(
                CancellationToken.None);
        }
        catch (DbUpdateConcurrencyException)
        {
            _db.ChangeTracker.Clear();

            return Fail<InterviewDetailsResponse>(
                "Conflict",
                "Interview scheduling conflicted with another update.");
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is SqlException sql &&
                  sql.Number is 2601 or 2627 or 1205)
        {
            _db.ChangeTracker.Clear();

            return Fail<InterviewDetailsResponse>(
                "Conflict",
                "Concurrent interview scheduling conflict. Reload and retry.");
        }
        catch (SqlException ex)
            when (ex.Number == 1205)
        {
            _db.ChangeTracker.Clear();

            return Fail<InterviewDetailsResponse>(
                "Conflict",
                "Concurrent scheduling conflict. Reload and retry.");
        }

        return await GetInterviewAsync(
            actorUserId,
            interviewId,
            cancellationToken);
    }

    private void StageInterviewAudit(
        Guid actorUserId,
        string action,
        Guid interviewId)
    {
        _audit.StageEvent(new AuditWriteRequest
        {
            ActorUserId = actorUserId,
            ActorRole = AppRoles.HRManager,
            Module = "Recruitment",
            Action = action,
            EntityType = "InterviewRound",
            EntityId = interviewId,
            Outcome = "success"
        });
    }

    private void StageInterviewNotification(
        Guid recipientUserId,
        Guid interviewId,
        string type,
        string title,
        string message,
        DateTime nowUtc)
    {
        _db.Notifications.Add(new Notification
        {
            RecipientUserId = recipientUserId,
            Type = type,
            Title = title,
            Message = message,
            TargetType = "InterviewRound",
            TargetId = interviewId,
            IsRead = false,
            CreatedAtUtc = nowUtc
        });
    }
}
