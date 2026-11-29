using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Policies;

public sealed partial class HrPolicyService
{
    private async Task<bool>
        StageOnboardingPolicyCompletionAsync(
            Guid actorUserId,
            string role,
            HrPolicyVersion version,
            PolicyAcknowledgement acknowledgement,
            CancellationToken cancellationToken)
    {
        if (role != AppRoles.Employee)
            return false;

        if (_db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Policy onboarding completion requires a transaction.");
        }

        if (acknowledgement.UserId != actorUserId ||
            acknowledgement.PolicyVersionId != version.Id ||
            !version.VisibleToEmployees ||
            !version.RequiresAcknowledgement)
        {
            throw new InvalidOperationException(
                "Invalid policy acknowledgement binding.");
        }

        var employee = await _db.Employees
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.UserId == actorUserId &&
                     x.IsActive,
                cancellationToken);

        if (employee is null)
            return false;

        var taskKey = $"policy-{version.PolicyId:N}";

        var task = await _db.OnboardingTasks
            .AsTracking()
            .SingleOrDefaultAsync(
                x => x.EmployeeId == employee.Id &&
                     x.TaskKey == taskKey &&
                     x.TaskVersion == version.Version,
                cancellationToken);

        if (task is null)
            return false;

        if (task.TaskType !=
                OnboardingTaskTypes.PolicyAcknowledgement ||
            task.OwnerRole !=
                OnboardingTaskOwners.Employee ||
            task.AssignedUserId != actorUserId ||
            task.PolicyVersionId != version.Id)
        {
            throw new InvalidOperationException(
                "Onboarding policy task binding is inconsistent.");
        }

        if (task.Status ==
            OnboardingTaskStatuses.Completed)
        {
            if (task.PolicyAcknowledgementId !=
                    acknowledgement.Id ||
                task.CompletedByUserId != actorUserId ||
                task.CompletedAtUtc is null)
            {
                throw new InvalidOperationException(
                    "Existing onboarding policy evidence is inconsistent.");
            }

            return false;
        }

        if (task.Status !=
                OnboardingTaskStatuses.Pending ||
            task.CompletedByUserId.HasValue ||
            task.CompletedAtUtc.HasValue ||
            task.PolicyAcknowledgementId.HasValue ||
            task.CompletionNote is not null)
        {
            throw new InvalidOperationException(
                "Invalid pending onboarding task evidence.");
        }

        var activationExists =
            await _db.EmployeeActivations
                .AsNoTracking()
                .AnyAsync(
                    x => x.Id == task.ActivationId &&
                         x.EmployeeId == employee.Id &&
                         x.CandidateUserId == actorUserId,
                    cancellationToken);

        if (!activationExists)
        {
            throw new InvalidOperationException(
                "Onboarding activation binding is inconsistent.");
        }

        var now = DateTime.UtcNow;

        if (now < task.CreatedAtUtc ||
            acknowledgement.AcknowledgedAtUtc > now)
        {
            throw new InvalidOperationException(
                "Invalid onboarding evidence timestamp.");
        }

        var taskEntry = _db.Entry(task);

        if (taskEntry.State == EntityState.Detached)
        {
            _db.OnboardingTasks.Attach(task);
            taskEntry = _db.Entry(task);
        }

        if (taskEntry.State != EntityState.Unchanged)
        {
            throw new DbUpdateConcurrencyException(
                "Policy onboarding task could not be tracked.");
        }

        task.Status =
            OnboardingTaskStatuses.Completed;

        task.CompletedByUserId = actorUserId;

        task.CompletedAtUtc = now;

        task.PolicyAcknowledgementId =
            acknowledgement.Id;

        task.CompletionNote =
            "Exact published policy version acknowledged.";

        _db.ChangeTracker.DetectChanges();

        if (taskEntry.State != EntityState.Modified)
        {
            throw new DbUpdateConcurrencyException(
                "Policy onboarding completion was not tracked.");
        }

        _audit.StageEvent(new AuditWriteRequest
        {
            ActorUserId = actorUserId,

            ActorRole = role,

            Module = "Onboarding",

            Action = "OnboardingTaskCompleted",

            EntityType = "OnboardingTask",

            EntityId = task.Id,

            Outcome = "success"
        });

        return true;
    }
}
