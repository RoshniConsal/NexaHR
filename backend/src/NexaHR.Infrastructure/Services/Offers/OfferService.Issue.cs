using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Offers;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Offers;

public sealed partial class OfferService
{
    // API-106: Issue or reissue an immutable offer version.
    public async Task<OfferOperationResult<OfferDetailsResponse>>
        IssueAsync(
            Guid actorUserId,
            Guid applicationId,
            IssueOfferRequest request,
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

            if (!CanManage(role))
            {
                return Fail<OfferDetailsResponse>(
                    "Forbidden",
                    "Access denied.");
            }

            var now = DateTime.UtcNow;

            if (request is null ||
                applicationId == Guid.Empty ||
                !request.ProposedJoiningDate.HasValue ||
                request.ProposedJoiningDate.Value <
                    BusinessDate(now) ||
                string.IsNullOrWhiteSpace(request.Terms) ||
                request.Terms.Length > 20000 ||
                string.IsNullOrWhiteSpace(
                    request.SelectionReason) ||
                request.SelectionReason.Length > 2000 ||
                request.CandidateInterestConfirmation?.Length > 2000 ||
                !TryResolveDeadline(
                    request,
                    now,
                    out var deadline) ||
                !TryParseRowVersion(
                    request.ApplicationRowVersion,
                    out var applicationVersion))
            {
                return Fail<OfferDetailsResponse>(
                    "ValidationError",
                    "Invalid offer request.");
            }

            if (BusinessDate(deadline) >
                request.ProposedJoiningDate.Value)
            {
                return Fail<OfferDetailsResponse>(
                    "ValidationError",
                    "Response deadline cannot follow the joining date.");
            }

            var application =
                await _db.CandidateApplications
                    .SingleOrDefaultAsync(
                        x => x.Id == applicationId,
                        cancellationToken);

            if (application is null)
            {
                return Fail<OfferDetailsResponse>(
                    "NotFound",
                    "Application not found.");
            }

            if (!application.RowVersion.SequenceEqual(
                    applicationVersion))
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Application has changed.");
            }

            if (application.Stage is not (
                    ApplicationStatuses.Interview or
                    ApplicationStatuses.UnderReview))
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Application is not eligible for an offer.");
            }

            if (!await HasConsistentApplicationStageAsync(
                    application,
                    now,
                    cancellationToken))
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Application stage history is inconsistent.");
            }

            var candidateRole = await GetActorRoleAsync(
                application.CandidateUserId,
                cancellationToken);

            if (candidateRole != AppRoles.Candidate)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Candidate account is not eligible.");
            }

            var revision = await _db.VacancyRevisions
                .AsNoTracking()
                .SingleOrDefaultAsync(x =>
                    x.Id == application.VacancyRevisionId &&
                    x.VacancyId == application.VacancyId,
                    cancellationToken);

            var vacancy = await _db.Vacancies
                .AsNoTracking()
                .SingleOrDefaultAsync(x =>
                    x.Id == application.VacancyId,
                    cancellationToken);

            if (revision is null ||
                vacancy is null ||
                !revision.SubmittedAtUtc.HasValue ||
                !vacancy.PublishedAtUtc.HasValue ||
                revision.Openings < 1 ||
                string.IsNullOrWhiteSpace(revision.Title) ||
                revision.Title.Length > 200 ||
                !VacancyEmploymentTypes.IsValid(
                    revision.EmploymentType))
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Approved vacancy revision is unavailable.");
            }

            var decision = await _db.VacancyDecisions
                .AsNoTracking()
                .Where(x =>
                    x.VacancyRevisionId == revision.Id)
                .OrderByDescending(x => x.AtUtc)
                .ThenByDescending(x => x.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (decision is null ||
                decision.Decision !=
                    VacancyDecisionTypes.Approved ||
                decision.ApproverRole != AppRoles.CEO ||
                decision.AtUtc < revision.SubmittedAtUtc.Value ||
                decision.AtUtc > application.AppliedAtUtc)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Exact vacancy revision approval is required.");
            }

            var gateError = await ValidateInterviewGateAsync(
                application,
                now,
                cancellationToken);

            if (gateError is not null)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    gateError);
            }

            var offer = await _db.Offers
                .SingleOrDefaultAsync(x =>
                    x.ApplicationId == application.Id,
                    cancellationToken);

            var previousStage = application.Stage;

            var isReissue = offer is not null;

            if (offer is null)
            {
                if (application.Stage !=
                        ApplicationStatuses.Interview ||
                    !string.IsNullOrEmpty(
                        request.OfferRowVersion))
                {
                    return Fail<OfferDetailsResponse>(
                        "Conflict",
                        "Invalid initial offer state.");
                }

                offer = new Offer
                {
                    ApplicationId = application.Id,
                    CurrentVersion = 1,
                    CreatedByUserId = actorUserId,
                    CreatedAtUtc = now
                };

                _db.Offers.Add(offer);
            }
            else
            {
                if (application.Stage !=
                        ApplicationStatuses.UnderReview)
                {
                    return Fail<OfferDetailsResponse>(
                        "Conflict",
                        "Return the application to review before reissuing an offer.");
                }

                if (!TryParseRowVersion(
                        request.OfferRowVersion,
                        out var expectedOfferVersion))
                {
                    return Fail<OfferDetailsResponse>(
                        "ValidationError",
                        "Offer row version is required.");
                }

                if (!offer.RowVersion.SequenceEqual(
                        expectedOfferVersion))
                {
                    return Fail<OfferDetailsResponse>(
                        "Conflict",
                        "Offer has changed.");
                }

                if (string.IsNullOrWhiteSpace(
                        request.CandidateInterestConfirmation))
                {
                    return Fail<OfferDetailsResponse>(
                        "ValidationError",
                        "Candidate interest reconfirmation is required.");
                }

                var existing = await BuildDetailsAsync(
                    offer,
                    application,
                    offer.CurrentVersion,
                    AppRoles.HRManager,
                    cancellationToken);

                if (!existing.Success)
                {
                    return existing;
                }

                var previous = await _db.OfferVersions
                    .SingleAsync(x =>
                        x.OfferId == offer.Id &&
                        x.Version == offer.CurrentVersion,
                        cancellationToken);

                var latestReviewEvent =
                    await _db.ApplicationStageEvents
                        .AsNoTracking()
                        .Where(x =>
                            x.ApplicationId == application.Id)
                        .OrderByDescending(x => x.AtUtc)
                        .ThenByDescending(x => x.Id)
                        .FirstOrDefaultAsync(cancellationToken);

                if (latestReviewEvent is null ||
                    latestReviewEvent.ToStage !=
                        ApplicationStatuses.UnderReview ||
                    latestReviewEvent.FromStage is not (
                        ApplicationStatuses.OfferSent or
                        ApplicationStatuses.OfferDeclined) ||
                    latestReviewEvent.ActorRole !=
                        AppRoles.HRManager ||
                    string.IsNullOrWhiteSpace(
                        latestReviewEvent.Reason) ||
                    !previous.StatusChangedAtUtc.HasValue ||
                    latestReviewEvent.AtUtc <
                        previous.StatusChangedAtUtc.Value)
                {
                    return Fail<OfferDetailsResponse>(
                        "Conflict",
                        "A valid post-offer review transition is required.");
                }

                var effectiveStatus = previous.Status;

                if (effectiveStatus is not (
                        OfferStatuses.Expired or
                        OfferStatuses.Withdrawn or
                        OfferStatuses.Declined))
                {
                    return Fail<OfferDetailsResponse>(
                        "Conflict",
                        "Current offer cannot be reissued.");
                }

                if (offer.CurrentVersion == int.MaxValue)
                {
                    return Fail<OfferDetailsResponse>(
                        "Conflict",
                        "Offer version limit reached.");
                }

                offer.CurrentVersion++;
                offer.UpdatedAtUtc = now;
            }

            var version = new OfferVersion
            {
                OfferId = offer.Id,
                Version = offer.CurrentVersion,
                VacancyRevisionId = revision.Id,
                Position = revision.Title,
                EmploymentType = revision.EmploymentType,
                ProposedJoiningDate =
                    request.ProposedJoiningDate.Value,
                Terms = request.Terms.Trim(),
                ResponseDeadlineUtc = deadline,
                IssuedByUserId = actorUserId,
                IssuedAtUtc = now,
                SelectionReason =
                    request.SelectionReason.Trim(),
                CandidateInterestConfirmation =
                    request.CandidateInterestConfirmation?.Trim(),
                Status = OfferStatuses.AwaitingResponse
            };

            _db.OfferVersions.Add(version);

            _db.OfferLifecycleEvents.Add(
                new OfferLifecycleEvent
                {
                    OfferVersionId = version.Id,
                    Sequence = 1,
                    Action = OfferLifecycleActions.Issued,
                    NewStatus = OfferStatuses.AwaitingResponse,
                    ActorUserId = actorUserId,
                    ActorRole = AppRoles.HRManager,
                    CreatedAtUtc = now
                });

            application.Stage =
                ApplicationStatuses.OfferSent;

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
                        ToStage = application.Stage,
                        Reason = isReissue
                            ? "New offer version issued."
                            : "Offer issued.",
                        AtUtc = now
                    });
            }

            var eventType = isReissue
                ? "OfferReissued"
                : "OfferIssued";

            StageOfferAudit(
                actorUserId,
                AppRoles.HRManager,
                eventType,
                version.Id);

            StageOfferNotification(
                application.CandidateUserId,
                version.Id,
                eventType,
                "Employment offer available",
                "An employment offer is available. Review the current offer version and response deadline.",
                now);

            if (DateTime.UtcNow >= deadline)
            {
                return Fail<OfferDetailsResponse>(
                    "Conflict",
                    "Offer response deadline has elapsed.");
            }

            await _db.SaveChangesAsync(
                cancellationToken);

            var result = await BuildDetailsAsync(
                offer,
                application,
                version.Version,
                AppRoles.HRManager,
                cancellationToken);

            if (!result.Success)
            {
                return result;
            }

            await transaction.CommitAsync(
                CancellationToken.None);

            return result;
        }
        catch (DbUpdateConcurrencyException)
        {
            _db.ChangeTracker.Clear();

            return Fail<OfferDetailsResponse>(
                "Conflict",
                "Offer or application has changed.");
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is SqlException sql &&
                sql.Number is 2601 or 2627 or 1205)
        {
            _db.ChangeTracker.Clear();

            return Fail<OfferDetailsResponse>(
                "Conflict",
                "Concurrent offer operation detected.");
        }
        catch (SqlException exception)
            when (exception.Number == 1205)
        {
            _db.ChangeTracker.Clear();

            return Fail<OfferDetailsResponse>(
                "Conflict",
                "Concurrent offer operation detected.");
        }
    }
}
