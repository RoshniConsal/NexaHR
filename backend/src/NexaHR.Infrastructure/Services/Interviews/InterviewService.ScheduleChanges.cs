using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Interviews;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Interviews;

public sealed partial class InterviewService
{
    // API-100
    public Task<InterviewOperationResult<InterviewDetailsResponse>>
        RescheduleInterviewAsync(
            Guid actorUserId,
            Guid interviewId,
            RescheduleInterviewRequest request,
            CancellationToken cancellationToken = default)
    {
        return ChangeInterviewScheduleAsync(
            actorUserId,
            interviewId,
            request.RowVersion,
            request.Reason,
            request,
            cancellationToken);
    }

    // API-101
    public Task<InterviewOperationResult<InterviewDetailsResponse>>
        CancelInterviewAsync(
            Guid actorUserId,
            Guid interviewId,
            CancelInterviewRequest request,
            CancellationToken cancellationToken = default)
    {
        return ChangeInterviewScheduleAsync(
            actorUserId,
            interviewId,
            request.RowVersion,
            request.Reason,
            null,
            cancellationToken);
    }

    private async Task<
        InterviewOperationResult<InterviewDetailsResponse>>
        ChangeInterviewScheduleAsync(
            Guid actorUserId,
            Guid interviewId,
            string rowVersion,
            string reason,
            RescheduleInterviewRequest? reschedule,
            CancellationToken cancellationToken)
    {
        var role = await GetActorRoleAsync(actorUserId);

        if (!CanManage(role))
        {
            return Fail<InterviewDetailsResponse>(
                "Forbidden",
                "Only HR can change interview schedules.");
        }

        var normalizedReason = reason?.Trim() ?? "";

        if (normalizedReason.Length is < 1 or > 1000)
        {
            return Fail<InterviewDetailsResponse>(
                "ValidationError",
                "A valid reason is required.");
        }

        if (!TryParseRowVersion(
                rowVersion,
                out var expectedVersion))
        {
            return Fail<InterviewDetailsResponse>(
                "ValidationError",
                "Invalid interview row version.");
        }

        if (reschedule is not null)
        {
            var validationError = ValidateSchedule(
                reschedule,
                DateTime.UtcNow);

            if (validationError is not null)
            {
                return Fail<InterviewDetailsResponse>(
                    "ValidationError",
                    validationError);
            }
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
                    "Only scheduled interviews can be changed.");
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

            var latestHistory =
                await _db.InterviewScheduleHistories
                    .AsNoTracking()
                    .Where(x =>
                        x.InterviewRoundId == round.Id)
                    .OrderByDescending(x => x.Sequence)
                    .FirstOrDefaultAsync(cancellationToken);

            if (latestHistory is null ||
                latestHistory.Sequence < 1 ||
                latestHistory.Sequence == int.MaxValue ||
                latestHistory.Action is not (
                    InterviewScheduleActions.Scheduled or
                    InterviewScheduleActions.Rescheduled) ||
                latestHistory.NewStartsAtUtc != round.StartsAtUtc ||
                latestHistory.NewEndsAtUtc != round.EndsAtUtc ||
                latestHistory.NewMode != round.Mode ||
                latestHistory.NewLocation != round.Location)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Interview schedule history is inconsistent.");
            }

            var now = DateTime.UtcNow;

            if (now < latestHistory.CreatedAtUtc ||
                now < latestStageEvent.AtUtc ||
                now < round.CreatedAtUtc)
            {
                return Fail<InterviewDetailsResponse>(
                    "Conflict",
                    "Interview timestamps are inconsistent.");
            }

            var history = new InterviewScheduleHistory
            {
                InterviewRoundId = round.Id,
                Sequence = latestHistory.Sequence + 1,
                PreviousStartsAtUtc = round.StartsAtUtc,
                PreviousEndsAtUtc = round.EndsAtUtc,
                PreviousMode = round.Mode,
                PreviousLocation = round.Location,
                Reason = normalizedReason,
                ActorUserId = actorUserId,
                CreatedAtUtc = now
            };

            string action;
            string notificationTitle;
            string notificationMessage;

            if (reschedule is not null)
            {
                // Do not move a round that already contains
                // recorded feedback to a different schedule.
                if (round.CurrentFeedbackVersion != 0 ||
                    await _db.InterviewFeedbacks.AnyAsync(
                        x => x.InterviewRoundId == round.Id,
                        cancellationToken))
                {
                    return Fail<InterviewDetailsResponse>(
                        "Conflict",
                        "An interview with recorded feedback cannot be rescheduled.");
                }

                var startsAtUtc =
                    reschedule.StartsAtUtc!.Value.UtcDateTime;

                var endsAtUtc =
                    reschedule.EndsAtUtc!.Value.UtcDateTime;

                if (startsAtUtc <= now)
                {
                    return Fail<InterviewDetailsResponse>(
                        "ValidationError",
                        "Interview must start in the future.");
                }

                if (await HasOverlapAsync(
                        application.Id,
                        startsAtUtc,
                        endsAtUtc,
                        round.Id,
                        cancellationToken))
                {
                    return Fail<InterviewDetailsResponse>(
                        "Conflict",
                        "Interview overlaps another scheduled round.");
                }

                // Preserve round identity and its original label.
                if (reschedule.Label.Trim() != round.Label)
                {
                    return Fail<InterviewDetailsResponse>(
                        "ValidationError",
                        "Rescheduling cannot change the round label.");
                }

                var interviewers = string.IsNullOrWhiteSpace(
                    reschedule.Interviewers)
                    ? null
                    : reschedule.Interviewers.Trim();

                // Participant changes require a separate
                // versioned history contract.
                if (interviewers != round.Interviewers)
                {
                    return Fail<InterviewDetailsResponse>(
                        "ValidationError",
                        "Rescheduling cannot change interview participants.");
                }

                var location = reschedule.Location.Trim();

                if (round.StartsAtUtc == startsAtUtc &&
                    round.EndsAtUtc == endsAtUtc &&
                    round.Mode == reschedule.Mode &&
                    round.Location == location)
                {
                    return Fail<InterviewDetailsResponse>(
                        "ValidationError",
                        "No schedule changes were supplied.");
                }

                round.StartsAtUtc = startsAtUtc;
                round.EndsAtUtc = endsAtUtc;
                round.Mode = reschedule.Mode;
                round.Location = location;

                history.Action =
                    InterviewScheduleActions.Rescheduled;

                history.NewStartsAtUtc = startsAtUtc;
                history.NewEndsAtUtc = endsAtUtc;
                history.NewMode = round.Mode;
                history.NewLocation = round.Location;

                action = "InterviewRescheduled";
                notificationTitle = "Interview rescheduled";
                notificationMessage =
                    "Your interview schedule has changed. Check your current interview details.";
            }
            else
            {
                round.Status = InterviewStatuses.Cancelled;
                round.CancelledByUserId = actorUserId;
                round.CancelledAtUtc = now;

                history.Action =
                    InterviewScheduleActions.Cancelled;

                action = "InterviewCancelled";
                notificationTitle = "Interview cancelled";
                notificationMessage =
                    "Your scheduled interview has been cancelled.";
            }

            _db.Entry(round)
                .Property(x => x.RowVersion)
                .OriginalValue = expectedVersion;

            round.UpdatedByUserId = actorUserId;
            round.UpdatedAtUtc = now;

            _db.InterviewScheduleHistories.Add(history);

            // Advance the application concurrency token so
            // downstream hiring operations detect changes.
            application.UpdatedAtUtc = now;

            _db.Entry(application)
                .Property(x => x.UpdatedAtUtc)
                .IsModified = true;

            StageInterviewAudit(
                actorUserId,
                action,
                round.Id);

            StageInterviewNotification(
                application.CandidateUserId,
                round.Id,
                action,
                notificationTitle,
                notificationMessage,
                now);

            if (round.Status == InterviewStatuses.Cancelled &&
                round.CreatedByUserId != actorUserId)
            {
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
                        StageInterviewNotification(
                            responsibleHr.Id,
                            round.Id,
                            "InterviewCancelledForHr",
                            "Interview cancelled",
                            "An interview you scheduled was cancelled by HR.",
                            now);
                    }
                }
            }

            await _db.SaveChangesAsync(cancellationToken);

            if (round.RowVersion.Length != 8 ||
                round.RowVersion.SequenceEqual(expectedVersion))
            {
                throw new InvalidOperationException(
                    "Interview row version did not advance.");
            }

            await transaction.CommitAsync(
                CancellationToken.None);
        }
        catch (DbUpdateConcurrencyException)
        {
            _db.ChangeTracker.Clear();

            return Fail<InterviewDetailsResponse>(
                "Conflict",
                "Interview was changed by another request.");
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is SqlException sql &&
                  sql.Number is 2601 or 2627 or 1205)
        {
            _db.ChangeTracker.Clear();

            return Fail<InterviewDetailsResponse>(
                "Conflict",
                "Concurrent schedule change detected. Reload and retry.");
        }
        catch (SqlException ex)
            when (ex.Number == 1205)
        {
            _db.ChangeTracker.Clear();

            return Fail<InterviewDetailsResponse>(
                "Conflict",
                "Concurrent schedule change detected. Reload and retry.");
        }

        return await GetInterviewAsync(
            actorUserId,
            interviewId,
            cancellationToken);
    }
}
