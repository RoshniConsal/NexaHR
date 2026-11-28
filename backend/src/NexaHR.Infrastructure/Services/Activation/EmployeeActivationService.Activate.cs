using System.Data;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Activation;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Activation;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Activation;

public sealed partial class EmployeeActivationService
    : IEmployeeActivationService
{
    // API-113: Atomic candidate-to-employee activation.
    public async Task<
        ActivationOperationResult<EmployeeActivationResponse>>
        ActivateAsync(
            Guid actorUserId,
            Guid applicationId,
            string idempotencyKey,
            ActivateEmployeeRequest request,
            CancellationToken cancellationToken = default)
    {
        var employeeNumber = request.EmployeeNumber?.Trim()
            ?? string.Empty;

        var designation = request.Designation?.Trim()
            ?? string.Empty;

        if (applicationId == Guid.Empty
            || !IsValidIdempotencyKey(idempotencyKey)
            || request.OfferVersionId is null
            || request.OfferVersionId == Guid.Empty
            || request.WorkEmailVerificationId is null
            || request.WorkEmailVerificationId == Guid.Empty
            || request.DepartmentId is null
            || request.DepartmentId == Guid.Empty
            || request.JoiningDate is null
            || employeeNumber.Length is < 1 or > 50
            || designation.Length is < 1 or > 200
            || employeeNumber.Any(char.IsControl)
            || designation.Any(char.IsControl)
            || !TryParseRowVersion(
                request.ApplicationRowVersion,
                out var applicationRowVersion)
            || !TryParseRowVersion(
                request.OfferVersionRowVersion,
                out var offerRowVersion))
        {
            return Fail<EmployeeActivationResponse>(
                ActivationOperationStatus.ValidationError,
                "InvalidActivationRequest",
                "Valid activation details and idempotency key are required.");
        }

        var keyHash = HashText(idempotencyKey);

        var fingerprint = HashText(
            JsonSerializer.Serialize(new
            {
                ApplicationId = applicationId,
                request.OfferVersionId,
                request.WorkEmailVerificationId,
                EmployeeNumber = employeeNumber,
                request.DepartmentId,
                Designation = designation,
                request.JoiningDate,
                request.ApplicationRowVersion,
                request.OfferVersionRowVersion
            }));

        ActivationOperationResult<EmployeeActivationResponse>
            Conflict(string code, string message)
        {
            return Fail<EmployeeActivationResponse>(
                ActivationOperationStatus.Conflict,
                code,
                message);
        }

        try
        {
            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable,
                    cancellationToken);

            if (!await IsHrManagerAsync(actorUserId))
            {
                return Fail<EmployeeActivationResponse>(
                    ActivationOperationStatus.Forbidden,
                    "ActivationForbidden",
                    "Only an authorized HR Manager may activate employees.");
            }

            // Replay must be evaluated before stale row versions
            // or the changed candidate role are checked.

            var previous = await _db.EmployeeActivations
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.ActivatedByUserId == actorUserId
                        && x.IdempotencyKeyHash == keyHash,
                    cancellationToken);

            if (previous is not null)
            {
                if (previous.ApplicationId != applicationId
                    || previous.RequestFingerprint != fingerprint)
                {
                    return Conflict(
                        "IdempotencyKeyConflict",
                        "This idempotency key belongs to another request.");
                }

                var replay = await BuildActivationResponseAsync(
                    previous, true, cancellationToken);

                await transaction.CommitAsync(
                    CancellationToken.None);

                return Ok(replay);
            }

            var application = await _db.CandidateApplications
                .SingleOrDefaultAsync(
                    x => x.Id == applicationId,
                    cancellationToken);

            if (application is null)
            {
                return Fail<EmployeeActivationResponse>(
                    ActivationOperationStatus.NotFound,
                    "ApplicationNotFound",
                    "Application was not found.");
            }

            if (await _db.EmployeeActivations.AnyAsync(
                    x => x.ApplicationId == applicationId
                        || x.CandidateUserId ==
                            application.CandidateUserId,
                    cancellationToken))
            {
                return Conflict(
                    "EmployeeAlreadyActivated",
                    "This candidate has already been activated.");
            }

            if (application.Stage !=
                    ApplicationStatuses.OfferAccepted
                || !application.RowVersion.SequenceEqual(
                    applicationRowVersion))
            {
                return Conflict(
                    "ApplicationNotEligible",
                    "A current accepted application is required.");
            }

            var latestStage = await _db.ApplicationStageEvents
                .Where(x => x.ApplicationId == applicationId)
                .OrderByDescending(x => x.AtUtc)
                .FirstOrDefaultAsync(cancellationToken);

            if (latestStage is null
                || latestStage.ToStage !=
                    ApplicationStatuses.OfferAccepted
                || latestStage.ActorUserId !=
                    application.CandidateUserId
                || latestStage.ActorRole != AppRoles.Candidate)
            {
                return Conflict(
                    "ApplicationHistoryMismatch",
                    "Application acceptance history is inconsistent.");
            }

            if (await _db.ApplicationStageEvents.AnyAsync(
                    x => x.ApplicationId == applicationId
                        && (x.ToStage == ApplicationStatuses.Hired
                            || x.ToStage ==
                                ApplicationStatuses.Withdrawn),
                    cancellationToken))
            {
                return Conflict(
                    "TerminalApplicationHistory",
                    "Application is not eligible for activation.");
            }

            var candidate = await _users.FindByIdAsync(
                application.CandidateUserId.ToString());

            if (candidate is null
                || !await IsCandidateAsync(candidate))
            {
                return Conflict(
                    "CandidateNotEligible",
                    "Candidate account is not eligible.");
            }

            var offer = await _db.Offers
                .SingleOrDefaultAsync(
                    x => x.ApplicationId == applicationId,
                    cancellationToken);

            if (offer is null)
            {
                return Conflict(
                    "AcceptedOfferRequired",
                    "A current accepted offer is required.");
            }

            var version = await _db.OfferVersions
                .SingleOrDefaultAsync(
                    x => x.Id == request.OfferVersionId.Value
                        && x.OfferId == offer.Id
                        && x.Version == offer.CurrentVersion,
                    cancellationToken);

            if (version is null
                || version.Status != OfferStatuses.Accepted
                || version.VacancyRevisionId !=
                    application.VacancyRevisionId
                || !version.RowVersion.SequenceEqual(
                    offerRowVersion))
            {
                return Conflict(
                    "AcceptedOfferVersionMismatch",
                    "Exact current accepted offer version is required.");
            }

            var acceptance = await _db.OfferResponses
                .SingleOrDefaultAsync(
                    x => x.OfferVersionId == version.Id,
                    cancellationToken);

            if (acceptance is null
                || acceptance.CandidateUserId != candidate.Id
                || acceptance.Decision !=
                    OfferResponseDecisions.Accept
                || !acceptance.AcknowledgedTerms
                || acceptance.RespondedAtUtc >=
                    version.ResponseDeadlineUtc)
            {
                return Conflict(
                    "OfferAcceptanceEvidenceMissing",
                    "Valid candidate acceptance evidence is required.");
            }

            var verification =
                await _db.ApplicationWorkEmailVerifications
                    .SingleOrDefaultAsync(
                        x => x.Id ==
                            request.WorkEmailVerificationId.Value
                            && x.ApplicationId == applicationId
                            && x.OfferVersionId == version.Id,
                        cancellationToken);

            if (verification is null
                || !verification.ConfirmedAtUtc.HasValue
                || verification.RevokedAtUtc.HasValue
                || verification.ConsumedAtUtc.HasValue
                || verification.ConfirmedAtUtc.Value >=
                    verification.ExpiresAtUtc
                || verification.ConfirmedAtUtc.Value <
                    acceptance.RespondedAtUtc)
            {
                return Conflict(
                    "VerifiedWorkEmailRequired",
                    "A valid confirmed work email is required.");
            }

            var vacancy = await _db.Vacancies
                .SingleOrDefaultAsync(
                    x => x.Id == application.VacancyId,
                    cancellationToken);

            var revision = await _db.VacancyRevisions
                .SingleOrDefaultAsync(
                    x => x.Id == application.VacancyRevisionId
                        && x.VacancyId == application.VacancyId,
                    cancellationToken);

            if (vacancy is null
                || revision is null
                || vacancy.PublishedRevisionId != revision.Id
                || !revision.SubmittedAtUtc.HasValue
                || revision.Openings < 1
                || (vacancy.Status != VacancyStatuses.Published
                    && vacancy.Status != VacancyStatuses.Paused
                    && vacancy.Status != VacancyStatuses.Closed))
            {
                return Conflict(
                    "VacancyNotEligible",
                    "Approved published vacancy revision is required.");
            }

            var decision = await _db.VacancyDecisions
                .Where(x => x.VacancyRevisionId == revision.Id)
                .OrderByDescending(x => x.AtUtc)
                .FirstOrDefaultAsync(cancellationToken);

            if (decision is null
                || decision.ApproverRole != AppRoles.CEO
                || decision.Decision != VacancyDecisionTypes.Approved)
            {
                return Conflict(
                    "VacancyApprovalRequired",
                    "Exact vacancy revision must have CEO approval.");
            }

            var departmentExists = await _db.Departments
                .AnyAsync(
                    x => x.Id == request.DepartmentId.Value
                        && !x.IsArchived,
                    cancellationToken);

            if (!departmentExists
                || request.DepartmentId.Value !=
                    revision.DepartmentId
                || designation != version.Position
                || request.JoiningDate.Value !=
                    version.ProposedJoiningDate
                || string.IsNullOrWhiteSpace(
                    version.EmploymentType)
                || version.EmploymentType.Length > 50)
            {
                return Conflict(
                    "EmploymentTermsMismatch",
                    "Employment details must match the accepted offer.");
            }

            var now = DateTime.UtcNow;

            if (verification.ConfirmedAtUtc.Value > now)
            {
                return Conflict(
                    "InvalidVerificationTime",
                    "Verification confirmation time is invalid.");
            }

            if (await _db.Employees.AnyAsync(
                    x => x.UserId == candidate.Id
                        || x.EmployeeNumber == employeeNumber
                        || x.NormalizedWorkEmail ==
                            verification.NormalizedProposedEmail,
                    cancellationToken)
                || await _db.Users.AnyAsync(
                    x => x.NormalizedEmail ==
                        verification.NormalizedProposedEmail,
                    cancellationToken))
            {
                return Conflict(
                    "EmployeeIdentityConflict",
                    "Employee identity or work email is unavailable.");
            }

            if (await _db.AccountInvitations.AnyAsync(
                    x => x.NormalizedEmail ==
                            verification.NormalizedProposedEmail
                        && x.AcceptedAtUtc == null
                        && x.RevokedAtUtc == null
                        && x.ExpiresAtUtc > now,
                    cancellationToken))
            {
                return Conflict(
                    "WorkEmailReservationConflict",
                    "Work email is reserved by an account invitation.");
            }

            if (await _db.WorkEmailVerifications.AnyAsync(
                    x => x.NormalizedProposedEmail ==
                            verification.NormalizedProposedEmail
                        && x.ConfirmedAtUtc == null
                        && x.RevokedAtUtc == null
                        && x.ExpiresAtUtc > now,
                    cancellationToken)
                || await _db.ApplicationWorkEmailVerifications
                    .AnyAsync(
                        x => x.Id != verification.Id
                            && x.NormalizedProposedEmail ==
                                verification.NormalizedProposedEmail
                            && x.RevokedAtUtc == null
                            && x.ConsumedAtUtc == null
                            && (x.ConfirmedAtUtc != null
                                || x.ExpiresAtUtc > now),
                        cancellationToken))
            {
                return Conflict(
                    "WorkEmailReservationConflict",
                    "Work email is reserved by another verification.");
            }

            // Vacancy-wide capacity, not merely revision-wide.

            var allocated = await _db.EmployeeActivations
                .Where(x => x.VacancyId == vacancy.Id)
                .Select(x => x.AllocatedOpeningNumber)
                .ToListAsync(cancellationToken);

            var hiredCount = await _db.CandidateApplications
                .CountAsync(
                    x => x.VacancyId == vacancy.Id
                        && x.Stage == ApplicationStatuses.Hired,
                    cancellationToken);

            if (allocated.Count != hiredCount
                || allocated.Count >= revision.Openings
                || allocated.Any(
                    x => x < 1 || x > revision.Openings))
            {
                return Conflict(
                    "VacancyCapacityUnavailable",
                    "No consistent approved vacancy opening is available.");
            }

            var openingNumber = Enumerable
                .Range(1, revision.Openings)
                .First(x => !allocated.Contains(x));

            // Existing identity is retained.
            // Identity saves participate in this transaction.

            var removed = await _users.RemoveFromRoleAsync(
                candidate, AppRoles.Candidate);

            if (!removed.Succeeded)
            {
                return Conflict(
                    "RoleConversionFailed",
                    "Candidate role conversion failed.");
            }

            var added = await _users.AddToRoleAsync(
                candidate, AppRoles.Employee);

            if (!added.Succeeded)
            {
                return Conflict(
                    "RoleConversionFailed",
                    "Employee role assignment failed.");
            }

            var roles = await _users.GetRolesAsync(candidate);

            if (roles.Count != 1
                || roles[0] != AppRoles.Employee)
            {
                return Conflict(
                    "RoleConversionFailed",
                    "Employee role conversion is inconsistent.");
            }

            candidate.UpdatedAtUtc = now;

            var stamp = await _users.UpdateSecurityStampAsync(
                candidate);

            if (!stamp.Succeeded)
            {
                return Conflict(
                    "SecurityStampUpdateFailed",
                    "Identity security update failed.");
            }

            await _db.AuthSessions
                .Where(x => x.UserId == candidate.Id
                    && x.RevokedAtUtc == null)
                .ExecuteUpdateAsync(
                    setters => setters.SetProperty(
                        x => x.RevokedAtUtc,
                        (DateTime?)now),
                    cancellationToken);

            var employee = new Employee
            {
                UserId = candidate.Id,
                EmployeeNumber = employeeNumber,
                DepartmentId = request.DepartmentId.Value,
                Designation = designation,
                EmploymentType = version.EmploymentType,
                JoiningDate = request.JoiningDate.Value,
                WorkEmail = verification.ProposedEmail,
                NormalizedWorkEmail =
                    verification.NormalizedProposedEmail,
                WorkEmailVerifiedAtUtc =
                    verification.ConfirmedAtUtc,
                IsActive = true,
                CreatedByUserId = actorUserId,
                CreatedAtUtc = now
            };

            var activation = new EmployeeActivation
            {
                ApplicationId = applicationId,
                OfferVersionId = version.Id,
                WorkEmailVerificationId = verification.Id,
                EmployeeId = employee.Id,
                CandidateUserId = candidate.Id,
                VacancyId = vacancy.Id,
                VacancyRevisionId = revision.Id,
                AllocatedOpeningNumber = openingNumber,
                IdempotencyKeyHash = keyHash,
                RequestFingerprint = fingerprint,
                ActivatedByUserId = actorUserId,
                ActivatedAtUtc = now
            };

            _db.Employees.Add(employee);
            _db.EmployeeActivations.Add(activation);

            verification.ConsumedAtUtc = now;

            // The candidate can only be activated once.
            // Release unused reservations from other applications
            // without deleting historical verification evidence.

            var otherReservations = await (
                from pending in
                    _db.ApplicationWorkEmailVerifications
                join otherApplication in
                    _db.CandidateApplications
                    on pending.ApplicationId equals otherApplication.Id
                where otherApplication.CandidateUserId == candidate.Id
                    && pending.Id != verification.Id
                    && pending.RevokedAtUtc == null
                    && pending.ConsumedAtUtc == null
                select pending
            ).ToListAsync(cancellationToken);

            foreach (var reservation in otherReservations)
            {
                reservation.RevokedAtUtc = now;
            }

            application.Stage = ApplicationStatuses.Hired;
            application.UpdatedAtUtc = now;

            _db.ApplicationStageEvents.Add(
                new ApplicationStageEvent
                {
                    ApplicationId = applicationId,
                    ActorUserId = actorUserId,
                    ActorRole = AppRoles.HRManager,
                    FromStage = ApplicationStatuses.OfferAccepted,
                    ToStage = ApplicationStatuses.Hired,
                    Reason = "Employee activation completed.",
                    AtUtc = now
                });

            _db.EmploymentHistories.Add(
                new EmploymentHistory
                {
                    EmployeeId = employee.Id,
                    ChangeType = "EmployeeActivated",
                    PreviousValuesJson = "{}",
                    NewValuesJson = JsonSerializer.Serialize(
                        new
                        {
                            employee.EmployeeNumber,
                            employee.DepartmentId,
                            employee.Designation,
                            employee.EmploymentType,
                            employee.JoiningDate,
                            employee.WorkEmail,
                            employee.WorkEmailVerifiedAtUtc,
                            activation.ApplicationId,
                            activation.OfferVersionId,
                            activation.VacancyId,
                            activation.VacancyRevisionId,
                            activation.AllocatedOpeningNumber
                        }),
                    Reason = "Candidate activated from accepted offer.",
                    ChangedByUserId = actorUserId,
                    ChangedAtUtc = now
                });

            var taskCount = await StageInitialOnboardingAsync(
                employee,
                activation,
                actorUserId,
                now,
                cancellationToken);

            _audit.StageEvent(new AuditWriteRequest
            {
                ActorUserId = actorUserId,
                ActorRole = AppRoles.HRManager,
                Module = "Employees",
                Action = "EmployeeActivated",
                EntityType = "EmployeeActivation",
                EntityId = activation.Id,
                Outcome = "success"
            });

            await _db.SaveChangesAsync(cancellationToken);

            var result = CreateActivationResponse(
                activation,
                employee,
                taskCount,
                false);

            await transaction.CommitAsync(
                CancellationToken.None);

            return Ok(result);
        }
        catch (Exception exception)
            when (IsSqlConflict(exception))
        {
            _db.ChangeTracker.Clear();

            return Conflict(
                "ActivationConcurrencyConflict",
                "Activation state changed. Retry with the same idempotency key.");
        }
    }

    private async Task<int> StageInitialOnboardingAsync(
        Employee employee,
        EmployeeActivation activation,
        Guid actorUserId,
        DateTime now,
        CancellationToken cancellationToken)
    {
        var tasks = new List<OnboardingTask>();

        void AddTask(
            string key,
            string type,
            string title,
            string description,
            string owner,
            Guid? assignedUserId,
            Guid? policyVersionId = null,
            int taskVersion = 1)
        {
            tasks.Add(new OnboardingTask
            {
                EmployeeId = employee.Id,
                ActivationId = activation.Id,
                TaskKey = key,
                TaskVersion = taskVersion,
                TaskType = type,
                Title = title,
                Description = description,
                OwnerRole = owner,
                AssignedUserId = assignedUserId,
                PolicyVersionId = policyVersionId,
                DueDate = employee.JoiningDate,
                Status = OnboardingTaskStatuses.Pending,
                CreatedByUserId = actorUserId,
                CreatedAtUtc = now
            });
        }

        AddTask(
            "profile-completion",
            OnboardingTaskTypes.ProfileCompletion,
            "Complete employee profile",
            "Review and complete your employee profile.",
            OnboardingTaskOwners.Employee,
            employee.UserId);

        AddTask(
            "equipment-provision",
            OnboardingTaskTypes.EquipmentProvision,
            "Provide employee equipment",
            "Confirm required equipment has been provided.",
            OnboardingTaskOwners.HRManager,
            null);

        AddTask(
            "team-induction",
            OnboardingTaskTypes.TeamInduction,
            "Complete team induction",
            "Confirm the employee has completed team induction.",
            OnboardingTaskOwners.HRManager,
            null);

        AddTask(
            "external-account-confirmation",
            OnboardingTaskTypes.ExternalAccountConfirmation,
            "Confirm external accounts",
            "Confirm required external accounts have been provisioned.",
            OnboardingTaskOwners.HRManager,
            null);

        var policies = await (
            from policy in _db.HrPolicies.AsNoTracking()
            join version in _db.HrPolicyVersions.AsNoTracking()
                on policy.Id equals version.PolicyId
            where policy.CurrentPublishedVersion == version.Version
                && version.VisibleToEmployees
                && version.RequiresAcknowledgement
            select version
        ).ToListAsync(cancellationToken);

        foreach (var policy in policies)
        {
            AddTask(
                $"policy-{policy.PolicyId:N}",
                OnboardingTaskTypes.PolicyAcknowledgement,
                $"Acknowledge policy version {policy.Version}",
                "Read and acknowledge the exact published policy version.",
                OnboardingTaskOwners.Employee,
                employee.UserId,
                policy.Id,
                policy.Version);
        }

        _db.OnboardingTasks.AddRange(tasks);

        return tasks.Count;
    }

    private async Task<EmployeeActivationResponse>
        BuildActivationResponseAsync(
            EmployeeActivation activation,
            bool isReplay,
            CancellationToken cancellationToken)
    {
        var employee = await _db.Employees
            .AsNoTracking()
            .SingleAsync(
                x => x.Id == activation.EmployeeId,
                cancellationToken);

        var count = await _db.OnboardingTasks
            .CountAsync(
                x => x.ActivationId == activation.Id,
                cancellationToken);

        return CreateActivationResponse(
            activation,
            employee,
            count,
            isReplay);
    }

    private static EmployeeActivationResponse
        CreateActivationResponse(
            EmployeeActivation activation,
            Employee employee,
            int taskCount,
            bool isReplay)
    {
        return new EmployeeActivationResponse
        {
            ActivationId = activation.Id,
            ApplicationId = activation.ApplicationId,
            OfferVersionId = activation.OfferVersionId,
            EmployeeId = employee.Id,
            UserId = employee.UserId,
            EmployeeNumber = employee.EmployeeNumber,
            ApplicationStage = ApplicationStatuses.Hired,
            Role = AppRoles.Employee,
            JoiningDate = employee.JoiningDate,
            ActivatedAtUtc = AsUtc(activation.ActivatedAtUtc),
            AllocatedOpeningNumber =
                activation.AllocatedOpeningNumber,
            OnboardingTaskCount = taskCount,
            IsReplay = isReplay
        };
    }
}
