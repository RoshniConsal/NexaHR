using System.Data;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Activation;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Activation;

public sealed partial class EmployeeActivationService
{
    public async Task<
        ActivationOperationResult<
            ApplicationWorkEmailVerificationResponse>>
        RequestWorkEmailVerificationAsync(
            Guid actorUserId,
            Guid applicationId,
            RequestApplicationWorkEmailVerificationRequest request,
            CancellationToken cancellationToken = default)
    {
        if (applicationId == Guid.Empty
            || !request.OfferVersionId.HasValue
            || request.OfferVersionId.Value == Guid.Empty
            || !TryNormalizeEmail(
                request.WorkEmail,
                out var email,
                out var normalized)
            || !TryParseRowVersion(
                request.ApplicationRowVersion,
                out var expectedRowVersion))
        {
            return Fail<ApplicationWorkEmailVerificationResponse>(
                ActivationOperationStatus.ValidationError,
                "InvalidVerificationRequest",
                "Valid application, offer version, work email "
                + "and application row version are required.");
        }

        try
        {
            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable,
                    cancellationToken);

            if (!await IsHrManagerAsync(actorUserId))
            {
                return Fail<ApplicationWorkEmailVerificationResponse>(
                    ActivationOperationStatus.Forbidden,
                    "ActivationForbidden",
                    "Only an authorized HR Manager may "
                    + "request work email verification.");
            }

            var application = await _db.CandidateApplications
                .SingleOrDefaultAsync(
                    x => x.Id == applicationId,
                    cancellationToken);

            if (application is null)
            {
                return Fail<ApplicationWorkEmailVerificationResponse>(
                    ActivationOperationStatus.NotFound,
                    "ApplicationNotFound",
                    "Application was not found.");
            }

            if (application.Stage !=
                    ApplicationStatuses.OfferAccepted
                || !application.RowVersion.SequenceEqual(
                    expectedRowVersion))
            {
                return Fail<ApplicationWorkEmailVerificationResponse>(
                    ActivationOperationStatus.Conflict,
                    "ApplicationNotEligible",
                    "Application must have a current accepted offer "
                    + "and matching row version.");
            }

            var latestStage = await _db.ApplicationStageEvents
                .Where(x => x.ApplicationId == applicationId)
                .OrderByDescending(x => x.AtUtc)
                .Select(x => x.ToStage)
                .FirstOrDefaultAsync(cancellationToken);

            if (latestStage != ApplicationStatuses.OfferAccepted)
            {
                return Fail<ApplicationWorkEmailVerificationResponse>(
                    ActivationOperationStatus.Conflict,
                    "ApplicationHistoryMismatch",
                    "Application history is not consistent.");
            }

            var candidate = await _users.FindByIdAsync(
                application.CandidateUserId.ToString());

            if (candidate is null
                || !await IsCandidateAsync(candidate))
            {
                return Fail<ApplicationWorkEmailVerificationResponse>(
                    ActivationOperationStatus.Conflict,
                    "CandidateNotEligible",
                    "Candidate is not eligible for activation.");
            }

            var alreadyActivated =
                await _db.EmployeeActivations.AnyAsync(
                    x => x.ApplicationId == applicationId
                        || x.CandidateUserId ==
                            application.CandidateUserId,
                    cancellationToken);

            var existingEmployee =
                await _db.Employees.AnyAsync(
                    x => x.UserId ==
                        application.CandidateUserId,
                    cancellationToken);

            if (alreadyActivated || existingEmployee)
            {
                return Fail<ApplicationWorkEmailVerificationResponse>(
                    ActivationOperationStatus.Conflict,
                    "EmployeeAlreadyExists",
                    "Candidate has already been activated.");
            }

            var offer = await _db.Offers
                .SingleOrDefaultAsync(
                    x => x.ApplicationId == applicationId,
                    cancellationToken);

            if (offer is null)
            {
                return Fail<ApplicationWorkEmailVerificationResponse>(
                    ActivationOperationStatus.Conflict,
                    "AcceptedOfferRequired",
                    "A current accepted offer is required.");
            }

            var offerVersion = await _db.OfferVersions
                .SingleOrDefaultAsync(
                    x => x.Id == request.OfferVersionId.Value
                        && x.OfferId == offer.Id
                        && x.Version == offer.CurrentVersion,
                    cancellationToken);

            if (offerVersion is null
                || offerVersion.Status != OfferStatuses.Accepted
                || offerVersion.VacancyRevisionId !=
                    application.VacancyRevisionId)
            {
                return Fail<ApplicationWorkEmailVerificationResponse>(
                    ActivationOperationStatus.Conflict,
                    "AcceptedOfferVersionMismatch",
                    "The exact current accepted offer is required.");
            }

            var acceptedResponse = await _db.OfferResponses
                .AnyAsync(
                    x => x.OfferVersionId == offerVersion.Id
                        && x.CandidateUserId ==
                            application.CandidateUserId
                        && x.Decision ==
                            OfferResponseDecisions.Accept
                        && x.AcknowledgedTerms,
                    cancellationToken);

            if (!acceptedResponse)
            {
                return Fail<ApplicationWorkEmailVerificationResponse>(
                    ActivationOperationStatus.Conflict,
                    "OfferAcceptanceEvidenceMissing",
                    "Valid offer acceptance evidence is required.");
            }

            var loginEmailExists = await _db.Users.AnyAsync(
                x => x.NormalizedEmail == normalized,
                cancellationToken);

            var employeeEmailExists =
                await _db.Employees.AnyAsync(
                    x => x.NormalizedWorkEmail == normalized,
                    cancellationToken);

            var now = DateTime.UtcNow;

            var employeeVerificationExists =
                await _db.WorkEmailVerifications.AnyAsync(
                    x => x.NormalizedProposedEmail == normalized
                        && x.ConfirmedAtUtc == null
                        && x.RevokedAtUtc == null
                        && x.ExpiresAtUtc > now,
                    cancellationToken);

            var applicationVerificationExists =
                await _db.ApplicationWorkEmailVerifications
                    .AnyAsync(
                        x => x.ApplicationId != applicationId
                            && x.NormalizedProposedEmail ==
                                normalized
                            && x.RevokedAtUtc == null
                            && x.ConsumedAtUtc == null
                            && (x.ConfirmedAtUtc != null
                                || x.ExpiresAtUtc > now),
                        cancellationToken);

            var invitationEmailReserved =
                await _db.AccountInvitations.AnyAsync(
                    x => x.NormalizedEmail == normalized
                        && x.AcceptedAtUtc == null
                        && x.RevokedAtUtc == null
                        && x.ExpiresAtUtc > now,
                    cancellationToken);

            if (loginEmailExists
                || employeeEmailExists
                || invitationEmailReserved
                || employeeVerificationExists
                || applicationVerificationExists)
            {
                return Fail<ApplicationWorkEmailVerificationResponse>(
                    ActivationOperationStatus.Conflict,
                    "WorkEmailUnavailable",
                    "The proposed work email is unavailable.");
            }

            var previousVerifications =
                await _db.ApplicationWorkEmailVerifications
                    .Where(x =>
                        x.ApplicationId == applicationId
                        && x.RevokedAtUtc == null
                        && x.ConsumedAtUtc == null)
                    .ToListAsync(cancellationToken);

            var reusableVerification =
                previousVerifications.SingleOrDefault(
                    x => x.OfferVersionId == offerVersion.Id
                        && x.NormalizedProposedEmail == normalized
                        && (x.ConfirmedAtUtc.HasValue
                            || x.ExpiresAtUtc > now));

            if (reusableVerification is not null)
            {
                await transaction.CommitAsync(
                    CancellationToken.None);

                return Ok(
                    new ApplicationWorkEmailVerificationResponse
                    {
                        VerificationId =
                            reusableVerification.Id,
                        ApplicationId = applicationId,
                        OfferVersionId = offerVersion.Id,
                        Status =
                            reusableVerification.ConfirmedAtUtc.HasValue
                                ? "Confirmed"
                                : "Pending",
                        CreatedAtUtc =
                            AsUtc(reusableVerification.CreatedAtUtc),
                        ExpiresAtUtc =
                            AsUtc(reusableVerification.ExpiresAtUtc),
                        ConfirmedAtUtc =
                            AsNullableUtc(
                                reusableVerification.ConfirmedAtUtc)
                    });
            }

            foreach (var previous in previousVerifications)
            {
                previous.RevokedAtUtc = now;
            }

            // Release the filtered unique index before
            // inserting the replacement verification.
            // Both saves remain inside the same transaction.

            if (previousVerifications.Count > 0)
            {
                await _db.SaveChangesAsync(
                    cancellationToken);
            }

            var token = CreateVerificationToken();

            if (!TryHashVerificationToken(
                    token, out var tokenHash))
            {
                throw new InvalidOperationException(
                    "Verification token generation failed.");
            }

            var verification =
                new ApplicationWorkEmailVerification
                {
                    ApplicationId = applicationId,
                    OfferVersionId = offerVersion.Id,
                    ProposedEmail = email,
                    NormalizedProposedEmail = normalized,
                    TokenHash = tokenHash,
                    RequestedByUserId = actorUserId,
                    CreatedAtUtc = now,
                    ExpiresAtUtc = now.AddHours(1)
                };

            _db.ApplicationWorkEmailVerifications
                .Add(verification);

            // Protect both the application identifier
            // and token for the email worker.

            var emailPayload =
                $"{applicationId:D}:{token}";

            _db.AuthEmailOutbox.Add(
                new AuthEmailOutbox
                {
                    RecipientEmail = email,
                    EmailType =
                        "ApplicationWorkEmailVerification",
                    ProtectedToken =
                        _emailProtector.Protect(emailPayload),
                    CreatedAtUtc = now,
                    NextAttemptAtUtc = now,
                    ExpiresAtUtc =
                        verification.ExpiresAtUtc,
                    AttemptCount = 0
                });

            _audit.StageEvent(new AuditWriteRequest
            {
                ActorUserId = actorUserId,
                ActorRole = AppRoles.HRManager,
                Module = "Employees",
                Action =
                    "ApplicationWorkEmailVerificationRequested",
                EntityType =
                    "ApplicationWorkEmailVerification",
                EntityId = verification.Id,
                Outcome = "success"
            });

            await _db.SaveChangesAsync(
                cancellationToken);

            await transaction.CommitAsync(
                CancellationToken.None);

            return Ok(
                new ApplicationWorkEmailVerificationResponse
                {
                    VerificationId = verification.Id,
                    ApplicationId = applicationId,
                    OfferVersionId = offerVersion.Id,
                    Status = "Pending",
                    CreatedAtUtc =
                        AsUtc(verification.CreatedAtUtc),
                    ExpiresAtUtc =
                        AsUtc(verification.ExpiresAtUtc),
                    ConfirmedAtUtc = null
                });
        }
        catch (Exception exception)
            when (IsSqlConflict(exception))
        {
            return Fail<ApplicationWorkEmailVerificationResponse>(
                ActivationOperationStatus.Conflict,
                "VerificationConcurrencyConflict",
                "Verification state changed. "
                + "Refresh the application and retry.");
        }
    }
}
