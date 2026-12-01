using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.Interfaces.Privacy;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Privacy;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Privacy;

public sealed partial class PrivacyService
{
    private static (int Days, string Action)?
        GetRetentionSchedule(
            ProcessingPolicy policy,
            string category)
    {
        return category switch
        {
            "Candidate" => (
                policy.CandidateRetentionDays,
                policy.CandidateRetentionAction),

            "Employment" => (
                policy.EmploymentRetentionDays,
                policy.EmploymentRetentionAction),

            "Audit" => (
                policy.AuditRetentionDays,
                policy.AuditRetentionAction),

            _ => null
        };
    }

    private static bool IsValidSchedule(
        int days,
        string action)
    {
        return RetentionExecutionRules
            .IsValidSchedule(days, action);
    }

    private IQueryable<CandidateApplication>
        BuildCandidateRetentionQuery(DateTime cutoff)
    {
        return _db.CandidateApplications
            .AsNoTracking()
            .Where(a =>
                a.Stage == "Rejected" ||
                a.Stage == "Withdrawn")
            .Where(a =>
                _db.ApplicationStageEvents.Any(e =>
                    e.ApplicationId == a.Id &&
                    e.ToStage == a.Stage &&
                    e.AtUtc >= a.AppliedAtUtc &&
                    e.AtUtc <= cutoff &&
                    !_db.ApplicationStageEvents.Any(later =>
                        later.ApplicationId == a.Id &&
                        later.AtUtc > e.AtUtc) &&
                    !_db.ApplicationStageEvents.Any(other =>
                        other.ApplicationId == a.Id &&
                        other.Id != e.Id &&
                        other.AtUtc == e.AtUtc)))
            .Where(a =>
                !_db.Employees.Any(e =>
                    e.UserId == a.CandidateUserId) &&
                !_db.EmployeeActivations.Any(e =>
                    e.CandidateUserId == a.CandidateUserId ||
                    e.ApplicationId == a.Id))
            .Where(a =>
                !_db.CandidateApplications.Any(other =>
                    other.CandidateUserId == a.CandidateUserId &&
                    other.Id != a.Id &&
                    (
                        (other.Stage != "Rejected" &&
                         other.Stage != "Withdrawn") ||
                        !_db.ApplicationStageEvents.Any(e =>
                            e.ApplicationId == other.Id &&
                            e.ToStage == other.Stage &&
                            e.AtUtc >= other.AppliedAtUtc &&
                            e.AtUtc <= cutoff &&
                            !_db.ApplicationStageEvents.Any(later =>
                                later.ApplicationId == other.Id &&
                                later.AtUtc > e.AtUtc) &&
                            !_db.ApplicationStageEvents.Any(tied =>
                                tied.ApplicationId == other.Id &&
                                tied.Id != e.Id &&
                                tied.AtUtc == e.AtUtc))
                    )))
            .Where(a =>
                !_db.CandidateApplications.Any(other =>
                    other.Id != a.Id &&
                    other.DocumentId == a.DocumentId))
            .Where(a =>
                _db.Set<NexaHR.Domain.Entities.CvDocument>()
                    .Any(d =>
                        d.Id == a.DocumentId &&
                        d.OwnerUserId == a.CandidateUserId &&
                        d.ScannedAtUtc != null &&
                        d.ScanStatus != "Pending"))
            .Where(a =>
                !_db.Set<NexaHR.Domain.Entities.CvExtractionRun>()
                    .Any(run =>
                        (run.ApplicationId == a.Id ||
                         run.DocumentId == a.DocumentId) &&
                        (run.CompletedAtUtc == null ||
                         run.Status == "Queued" ||
                         run.Status == "Processing")))
            .Where(a =>
                !_db.Set<NexaHR.Domain.Entities.CvAiAnalysisRun>()
                    .Any(run =>
                        (run.ApplicationId == a.Id ||
                         run.DocumentId == a.DocumentId) &&
                        (run.CompletedAtUtc == null ||
                         run.Status == "Queued" ||
                         run.Status == "Processing")));
    }

    // API-156: Read-only retention eligibility preview
    public async Task<
        PrivacyOperationResponse<RetentionPreviewResponse>>
        PreviewRetentionAsync(
            Guid actorId,
            RetentionPreviewRequest request)
    {
        if (!await HasGovernanceAccessAsync(actorId))
        {
            return Failure<RetentionPreviewResponse>(
                "forbidden",
                "Governance permission is required.");
        }

        if (!ValidRequest(request))
        {
            return Failure<RetentionPreviewResponse>(
                "invalid_request",
                "Invalid retention preview request.");
        }

        var policy = await LatestPolicyAsync();

        if (policy is null)
        {
            return Failure<RetentionPreviewResponse>(
                "policy_not_configured",
                "Record a processing policy first.");
        }

        if (!RetentionExecutionRules.IsValidPolicyVersion(
            request.PolicyVersion, policy.Version))
        {
            return Failure<RetentionPreviewResponse>(
                "version_conflict",
                "Reload the latest processing policy.");
        }

        var schedule = GetRetentionSchedule(
            policy,
            request.DataCategory);

        if (schedule is null ||
            !IsValidSchedule(
                schedule.Value.Days,
                schedule.Value.Action))
        {
            return Failure<RetentionPreviewResponse>(
                "invalid_schedule",
                "Retention schedule is invalid.");
        }

        var cutoff = DateTime.UtcNow.AddDays(
            -schedule.Value.Days);

        int? eligibleCount = null;
        int? heldCount = null;

        if (request.DataCategory == "Candidate")
        {
            var candidates = BuildCandidateRetentionQuery(cutoff);

            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    System.Data.IsolationLevel.Serializable);

            var held = candidates.Where(a =>
                _db.LegalHolds.Any(h =>
                    h.SubjectId == a.CandidateUserId &&
                    h.IsActive &&
                    (h.Scope == "Candidate" ||
                     h.Scope == "All")));

            heldCount = await held.CountAsync();

            eligibleCount = await candidates
                .Where(a =>
                    !_db.LegalHolds.Any(h =>
                        h.SubjectId == a.CandidateUserId &&
                        h.IsActive &&
                        (h.Scope == "Candidate" ||
                         h.Scope == "All")))
                .CountAsync();

            await transaction.CommitAsync();
        }

        return Success(new RetentionPreviewResponse
        {
            PolicyVersion = policy.Version,
            DataCategory = request.DataCategory,
            Action = schedule.Value.Action,
            CutoffUtc = cutoff,
            MaxRecords = request.MaxRecords,

            EligibleCount = eligibleCount,
            HeldCount = heldCount,

            CanExecute = false,
            Status = "Blocked",
            BlockReason = request.DataCategory switch
            {
                "Employment" =>
                    "employment_termination_evidence_required",

                "Audit" =>
                    "audit_retention_mapping_required",

                _ => "retention_integration_pending"
            }
        });
    }

    // API-157: Explicit retention run authorization
    public async Task<
        PrivacyOperationResponse<RetentionRunResponse>>
        CreateRetentionRunAsync(
            Guid actorId,
            CreateRetentionRunRequest request)
    {
        if (!await HasGovernanceAccessAsync(actorId))
        {
            return Failure<RetentionRunResponse>(
                "forbidden",
                "Governance permission is required.");
        }

        if (!ValidRequest(request) ||
            string.IsNullOrWhiteSpace(
                request.AuthorizationReason) ||
            request.AuthorizationReason.Trim().Length < 3)
        {
            return Failure<RetentionRunResponse>(
                "invalid_request",
                "A valid authorization reason is required.");
        }

        if (request.ConfirmAuthorization != true)
        {
            return Failure<RetentionRunResponse>(
                "authorization_required",
                "Explicit retention authorization is required.");
        }

        var policy = await LatestPolicyAsync();

        if (policy is null)
        {
            return Failure<RetentionRunResponse>(
                "policy_not_configured",
                "Record a processing policy first.");
        }

        if (!RetentionExecutionRules.IsValidPolicyVersion(
            request.PolicyVersion, policy.Version))
        {
            return Failure<RetentionRunResponse>(
                "version_conflict",
                "Reload the latest processing policy.");
        }

        var schedule = GetRetentionSchedule(
            policy,
            request.DataCategory);

        if (schedule is null ||
            !IsValidSchedule(
                schedule.Value.Days,
                schedule.Value.Action))
        {
            return Failure<RetentionRunResponse>(
                "invalid_schedule",
                "Retention schedule is invalid.");
        }

        // Fail closed until:
        // - company approval evidence is verified
        // - eligibility queries are integrated
        // - legal holds are rechecked transactionally
        // - bounded execution worker is tested
        //
        // No executable run is queued at this stage.
        // Persist non-destructive evidence of the blocked request.
        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                System.Data.IsolationLevel.Serializable);

        var currentPolicy = await LatestPolicyAsync();

        if (currentPolicy is null ||
            currentPolicy.Id != policy.Id)
        {
            return Failure<RetentionRunResponse>(
                "version_conflict",
                "Reload the latest processing policy.");
        }

        var now = DateTime.UtcNow;

        var blockedRun = new RetentionRun
        {
            ProcessingPolicyId = policy.Id,
            AuthorizedByUserId = actorId,
            DataCategory = request.DataCategory,
            Action = schedule.Value.Action,
            AuthorizationReason =
                request.AuthorizationReason.Trim(),
            Status = RetentionExecutionRules.Blocked,
            MaxRecords = request.MaxRecords,
            EligibleCount = 0,
            ProcessedCount = 0,
            HeldCount = 0,
            FailedCount = 0,
            CutoffUtc = now.AddDays(-schedule.Value.Days),
            CreatedAtUtc = now,
            CompletedAtUtc = now,
            ResultCode = request.DataCategory switch
            {
                RetentionExecutionRules.Employment =>
                    RetentionExecutionRules
                        .EmploymentEvidenceRequired,

                RetentionExecutionRules.Audit =>
                    RetentionExecutionRules
                        .AuditMappingRequired,

                _ => RetentionExecutionRules
                    .IntegrationPending
            }
        };

        _db.RetentionRuns.Add(blockedRun);

        _audit.StageEvent(new AuditWriteRequest
        {
            ActorUserId = actorId,
            ActorRole = AppRoles.HRManager,
            Module = "Privacy",
            Action = "RetentionExecutionBlocked",
            EntityType = "ProcessingPolicy",
            EntityId = policy.Id,
            Outcome = "denied",
            ReasonCode = "retention_integration_pending"
        });

        await _db.SaveChangesAsync();
        await transaction.CommitAsync();

        return new PrivacyOperationResponse<RetentionRunResponse>
        {
            Success = false,
            Code = "retention_integration_pending",
            Message = "Retention execution is not yet enabled.",
            Data = new RetentionRunResponse
            {
                RunId = blockedRun.Id,
                PolicyVersion = policy.Version,
                DataCategory = blockedRun.DataCategory,
                Action = blockedRun.Action,
                Status = blockedRun.Status,
                MaxRecords = blockedRun.MaxRecords,
                EligibleCount = null,
                HeldCount = null,
                ProcessedCount = 0,
                FailedCount = 0,
                CutoffUtc = blockedRun.CutoffUtc,
                CreatedAtUtc = blockedRun.CreatedAtUtc,
                CompletedAtUtc = blockedRun.CompletedAtUtc,
                ResultCode = blockedRun.ResultCode
            }
        };
    }

    // API-158: Authorized retention run evidence
    public async Task<
        PrivacyOperationResponse<RetentionRunResponse>>
        GetRetentionRunAsync(
            Guid actorId,
            Guid runId)
    {
        if (!await HasGovernanceAccessAsync(actorId))
        {
            return Failure<RetentionRunResponse>(
                "forbidden",
                "Governance permission is required.");
        }

        if (runId == Guid.Empty)
        {
            return Failure<RetentionRunResponse>(
                "invalid_request",
                "A valid run identifier is required.");
        }

        var result = await (
            from run in _db.RetentionRuns.AsNoTracking()

            join policy in
                _db.ProcessingPolicies.AsNoTracking()
                on run.ProcessingPolicyId equals policy.Id

            where run.Id == runId

            select new RetentionRunResponse
            {
                RunId = run.Id,
                PolicyVersion = policy.Version,
                DataCategory = run.DataCategory,
                Action = run.Action,
                Status = run.Status,
                MaxRecords = run.MaxRecords,

                EligibleCount =
                    run.Status == "Pending" ||
                    run.Status == "Blocked"
                    ? (int?)null
                    : run.EligibleCount,

                ProcessedCount = run.ProcessedCount,

                HeldCount =
                    run.Status == "Pending" ||
                    run.Status == "Blocked"
                    ? (int?)null
                    : run.HeldCount,

                FailedCount = run.FailedCount,
                CutoffUtc = DateTime.SpecifyKind(
                    run.CutoffUtc, DateTimeKind.Utc),
                CreatedAtUtc = DateTime.SpecifyKind(
                    run.CreatedAtUtc, DateTimeKind.Utc),
                StartedAtUtc = run.StartedAtUtc.HasValue
                    ? DateTime.SpecifyKind(
                        run.StartedAtUtc.Value,
                        DateTimeKind.Utc)
                    : (DateTime?)null,
                CompletedAtUtc = run.CompletedAtUtc.HasValue
                    ? DateTime.SpecifyKind(
                        run.CompletedAtUtc.Value,
                        DateTimeKind.Utc)
                    : (DateTime?)null,

                ResultCode = run.ResultCode
            }
        ).SingleOrDefaultAsync();

        if (result is null)
        {
            return Failure<RetentionRunResponse>(
                "not_found",
                "Retention run was not found.");
        }

        return Success(result);
    }
}
