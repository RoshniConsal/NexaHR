using System.Data;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Activation;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Activation;

public sealed partial class EmployeeActivationService
{
    public async Task<ActivationOperationResult<bool>>
        ConfirmWorkEmailVerificationAsync(
            Guid applicationId,
            ConfirmApplicationWorkEmailVerificationRequest request,
            CancellationToken cancellationToken = default)
    {
        if (applicationId == Guid.Empty
            || !TryHashVerificationToken(
                request.Token,
                out var tokenHash))
        {
            return InvalidVerification();
        }

        try
        {
            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable,
                    cancellationToken);

            var verification =
                await _db.ApplicationWorkEmailVerifications
                    .SingleOrDefaultAsync(
                        x => x.ApplicationId == applicationId
                            && x.TokenHash == tokenHash,
                        cancellationToken);

            var now = DateTime.UtcNow;

            if (verification is null
                || verification.ConfirmedAtUtc.HasValue
                || verification.RevokedAtUtc.HasValue
                || verification.ConsumedAtUtc.HasValue
                || verification.ExpiresAtUtc <= now
                || verification.CreatedAtUtc > now)
            {
                return InvalidVerification();
            }

            var application =
                await _db.CandidateApplications
                    .SingleOrDefaultAsync(
                        x => x.Id == applicationId,
                        cancellationToken);

            if (application is null
                || application.Stage !=
                    ApplicationStatuses.OfferAccepted)
            {
                return InvalidVerification();
            }

            var latestStage =
                await _db.ApplicationStageEvents
                    .Where(x =>
                        x.ApplicationId == applicationId)
                    .OrderByDescending(x => x.AtUtc)
                    .Select(x => x.ToStage)
                    .FirstOrDefaultAsync(
                        cancellationToken);

            if (latestStage !=
                ApplicationStatuses.OfferAccepted)
            {
                return InvalidVerification();
            }

            var candidate =
                await _users.FindByIdAsync(
                    application.CandidateUserId.ToString());

            if (candidate is null
                || !await IsCandidateAsync(candidate))
            {
                return InvalidVerification();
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
                return InvalidVerification();
            }

            var offer = await _db.Offers
                .SingleOrDefaultAsync(
                    x => x.ApplicationId == applicationId,
                    cancellationToken);

            if (offer is null)
            {
                return InvalidVerification();
            }

            var offerVersion =
                await _db.OfferVersions
                    .SingleOrDefaultAsync(
                        x => x.Id ==
                            verification.OfferVersionId
                            && x.OfferId == offer.Id
                            && x.Version ==
                                offer.CurrentVersion,
                        cancellationToken);

            if (offerVersion is null
                || offerVersion.Status !=
                    OfferStatuses.Accepted
                || offerVersion.VacancyRevisionId !=
                    application.VacancyRevisionId)
            {
                return InvalidVerification();
            }

            var acceptedResponse =
                await _db.OfferResponses.AnyAsync(
                    x => x.OfferVersionId ==
                            offerVersion.Id
                        && x.CandidateUserId ==
                            application.CandidateUserId
                        && x.Decision ==
                            OfferResponseDecisions.Accept
                        && x.AcknowledgedTerms,
                    cancellationToken);

            if (!acceptedResponse)
            {
                return InvalidVerification();
            }

            if (!TryNormalizeEmail(
                    verification.ProposedEmail,
                    out var email,
                    out var normalized)
                || email != verification.ProposedEmail
                || normalized !=
                    verification.NormalizedProposedEmail)
            {
                return InvalidVerification();
            }

            var loginEmailExists =
                await _db.Users.AnyAsync(
                    x => x.NormalizedEmail == normalized,
                    cancellationToken);

            var employeeEmailExists =
                await _db.Employees.AnyAsync(
                    x => x.NormalizedWorkEmail ==
                        normalized,
                    cancellationToken);

            var employeeVerificationExists =
                await _db.WorkEmailVerifications.AnyAsync(
                    x => x.NormalizedProposedEmail ==
                            normalized
                        && x.ConfirmedAtUtc == null
                        && x.RevokedAtUtc == null
                        && x.ExpiresAtUtc > now,
                    cancellationToken);

            var otherApplicationVerificationExists =
                await _db.ApplicationWorkEmailVerifications
                    .AnyAsync(
                        x => x.Id != verification.Id
                            && x.NormalizedProposedEmail ==
                                normalized
                            && x.RevokedAtUtc == null
                            && x.ConsumedAtUtc == null
                            && (
                                x.ConfirmedAtUtc != null
                                || x.ExpiresAtUtc > now
                            ),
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
                || otherApplicationVerificationExists)
            {
                return InvalidVerification();
            }

            // Recheck expiry immediately before confirmation.

            now = DateTime.UtcNow;

            if (verification.ExpiresAtUtc <= now)
            {
                return InvalidVerification();
            }

            verification.ConfirmedAtUtc = now;

            // The mailbox token holder is not assumed
            // to be an authenticated Candidate.

            _audit.StageEvent(new AuditWriteRequest
            {
                ActorUserId = null,
                ActorRole = "System",
                Module = "Employees",
                Action = "ApplicationWorkEmailVerified",
                EntityType =
                    "ApplicationWorkEmailVerification",
                EntityId = verification.Id,
                Outcome = "success"
            });

            await _db.SaveChangesAsync(
                cancellationToken);

            await transaction.CommitAsync(
                CancellationToken.None);

            return Ok(true);
        }
        catch (Exception exception)
            when (IsSqlConflict(exception))
        {
            return Fail<bool>(
                ActivationOperationStatus.Conflict,
                "VerificationConcurrencyConflict",
                "Verification state changed. "
                + "Please request a new verification "
                + "if confirmation did not succeed.");
        }
    }

    private static ActivationOperationResult<bool>
        InvalidVerification()
    {
        return Fail<bool>(
            ActivationOperationStatus.ValidationError,
            "InvalidApplicationWorkEmailVerification",
            "The verification is invalid, expired, "
            + "already used or no longer available.");
    }
}
