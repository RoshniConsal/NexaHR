using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.DTOs.Onboarding;
using NexaHR.Application.Interfaces.Onboarding;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Onboarding;

public sealed partial class OnboardingService
    : IOnboardingService
{
    // API-116: Complete an authorized non-policy task.
    public async Task<
        OnboardingOperationResult<OnboardingCompletionResponse>>
        CompleteTaskAsync(
            Guid actorUserId,
            Guid taskId,
            CompleteOnboardingTaskRequest request,
            CancellationToken cancellationToken = default)
    {
        const string invalid = "ValidationError";
        const string conflict = "Conflict";
        const string forbidden = "Forbidden";

        if (taskId == Guid.Empty ||
            request.TaskVersion is null ||
            request.TaskVersion.Value < 1 ||
            request.Completed != true ||
            !TryParseRowVersion(
                request.RowVersion,
                out var expectedRowVersion))
        {
            return Fail<OnboardingCompletionResponse>(
                invalid,
                "A valid task version, row version and completion confirmation are required.");
        }

        var note = request.CompletionNote?.Trim();

        if (string.IsNullOrWhiteSpace(note))
            note = null;

        if (note is not null &&
            (note.Length > 2000 ||
             note.Any(char.IsControl)))
        {
            return Fail<OnboardingCompletionResponse>(
                invalid,
                "Invalid completion note.");
        }

        try
        {
            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable,
                    cancellationToken);

            var role = await GetActorRoleAsync(actorUserId);

            if (role is null)
            {
                return Fail<OnboardingCompletionResponse>(
                    forbidden,
                    "Onboarding completion is not permitted.");
            }

            var task = await _db.OnboardingTasks
                .AsTracking()
                .SingleOrDefaultAsync(
                    x => x.Id == taskId,
                    cancellationToken);

            if (task is null ||
                !await ScopedEmployees(
                        actorUserId,
                        role)
                    .AnyAsync(
                        x => x.Id == task.EmployeeId,
                        cancellationToken))
            {
                return Fail<OnboardingCompletionResponse>(
                    "NotFound",
                    "Onboarding task not found.");
            }

            var employee = await _db.Employees
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.Id == task.EmployeeId,
                    cancellationToken);

            if (employee is null || !employee.IsActive)
            {
                return Fail<OnboardingCompletionResponse>(
                    conflict,
                    "An active employee record is required.");
            }

            if (!OwnsTask(task, actorUserId, role) ||
                (role == AppRoles.Employee &&
                 employee.UserId != actorUserId))
            {
                return Fail<OnboardingCompletionResponse>(
                    forbidden,
                    "Only the authorized task owner may complete this task.");
            }

            if (task.TaskVersion !=
                request.TaskVersion.Value)
            {
                return Fail<OnboardingCompletionResponse>(
                    conflict,
                    "The onboarding task version has changed.");
            }

            if (task.TaskType ==
                OnboardingTaskTypes.PolicyAcknowledgement)
            {
                return Fail<OnboardingCompletionResponse>(
                    conflict,
                    "Policy tasks must be completed through exact policy version acknowledgement.");
            }

            if (task.Status ==
                OnboardingTaskStatuses.Completed)
            {
                if (task.CompletedByUserId != actorUserId ||
                    task.CompletedAtUtc is null ||
                    !string.Equals(
                        task.CompletionNote,
                        note,
                        StringComparison.Ordinal))
                {
                    return Fail<OnboardingCompletionResponse>(
                        conflict,
                        "This task has already been completed.");
                }

                var replayResponse =
                    await BuildCompletionResponseAsync(
                        task,
                        actorUserId,
                        role,
                        true,
                        cancellationToken);

                await transaction.CommitAsync(
                    cancellationToken);

                return Ok(
                    replayResponse,
                    "Task already completed.");
            }

            if (task.Status !=
                OnboardingTaskStatuses.Pending)
            {
                return Fail<OnboardingCompletionResponse>(
                    conflict,
                    "The task is not pending.");
            }

            if (!task.RowVersion.SequenceEqual(
                    expectedRowVersion))
            {
                return Fail<OnboardingCompletionResponse>(
                    conflict,
                    "The onboarding task has changed. Refresh and retry.");
            }

            if (task.CompletedByUserId.HasValue ||
                task.CompletedAtUtc.HasValue ||
                task.CompletionNote is not null ||
                task.PolicyVersionId.HasValue ||
                task.PolicyAcknowledgementId.HasValue)
            {
                return Fail<OnboardingCompletionResponse>(
                    conflict,
                    "Existing task evidence is inconsistent.");
            }

            switch (task.TaskType)
            {
                case OnboardingTaskTypes.ProfileCompletion:

                    if (role != AppRoles.Employee)
                    {
                        return Fail<OnboardingCompletionResponse>(
                            forbidden,
                            "Only the employee may confirm profile completion.");
                    }

                    var profile = await _db.Users
                        .AsNoTracking()
                        .Where(x => x.Id == employee.UserId)
                        .Select(x => new
                        {
                            x.FullName,
                            x.PhoneNumber
                        })
                        .SingleOrDefaultAsync(
                            cancellationToken);

                    if (profile is null ||
                        string.IsNullOrWhiteSpace(
                            profile.FullName) ||
                        string.IsNullOrWhiteSpace(
                            profile.PhoneNumber))
                    {
                        return Fail<OnboardingCompletionResponse>(
                            conflict,
                            "Complete your profile name and phone number before confirming this task.");
                    }

                    break;

                case OnboardingTaskTypes.EquipmentProvision:
                case OnboardingTaskTypes.TeamInduction:
                case OnboardingTaskTypes.ExternalAccountConfirmation:

                    if (role != AppRoles.HRManager)
                    {
                        return Fail<OnboardingCompletionResponse>(
                            forbidden,
                            "Only HR may confirm this task.");
                    }

                    if (note is null)
                    {
                        return Fail<OnboardingCompletionResponse>(
                            invalid,
                            "A completion note is required for HR tasks.");
                    }

                    break;

                default:

                    return Fail<OnboardingCompletionResponse>(
                        conflict,
                        "Unsupported onboarding task type.");
            }

            var taskEntry = _db.Entry(task);

            if (taskEntry.State == EntityState.Detached)
            {
                _db.OnboardingTasks.Attach(task);
                taskEntry = _db.Entry(task);
            }

            if (taskEntry.State != EntityState.Unchanged)
            {
                return Fail<OnboardingCompletionResponse>(
                    conflict,
                    "The onboarding task could not be tracked. Refresh and retry.");
            }

            var originalRowVersion = task.RowVersion.ToArray();

            var now = DateTime.UtcNow;

            task.Status =
                OnboardingTaskStatuses.Completed;

            task.CompletedByUserId = actorUserId;

            task.CompletedAtUtc = now;

            task.CompletionNote = note;

            _db.ChangeTracker.DetectChanges();

            if (taskEntry.State != EntityState.Modified)
            {
                return Fail<OnboardingCompletionResponse>(
                    conflict,
                    "The onboarding task update could not be staged.");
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

            await _db.SaveChangesAsync(
                cancellationToken);

            var persistedTask = await _db.OnboardingTasks
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x => x.Id == task.Id,
                    cancellationToken);

            if (persistedTask is null ||
                persistedTask.Status !=
                    OnboardingTaskStatuses.Completed ||
                persistedTask.CompletedByUserId != actorUserId ||
                persistedTask.CompletedAtUtc != now ||
                persistedTask.CompletionNote != note ||
                persistedTask.RowVersion.Length != 8 ||
                persistedTask.RowVersion.SequenceEqual(
                    originalRowVersion) ||
                !persistedTask.RowVersion.SequenceEqual(
                    task.RowVersion))
            {
                await transaction.RollbackAsync(
                    CancellationToken.None);

                _db.ChangeTracker.Clear();

                return Fail<OnboardingCompletionResponse>(
                    conflict,
                    "The onboarding completion could not be persisted safely.");
            }

            var response =
                await BuildCompletionResponseAsync(
                    persistedTask,
                    actorUserId,
                    role,
                    false,
                    cancellationToken);

            await transaction.CommitAsync(
                CancellationToken.None);

            return Ok(
                response,
                "Onboarding task completed.");
        }
        catch (DbUpdateConcurrencyException)
        {
            _db.ChangeTracker.Clear();

            return Fail<OnboardingCompletionResponse>(
                conflict,
                "The task was changed concurrently. Refresh and retry.");
        }
        catch (DbUpdateException ex)
            when (IsOnboardingSqlConflict(ex))
        {
            _db.ChangeTracker.Clear();

            return Fail<OnboardingCompletionResponse>(
                conflict,
                "A concurrent onboarding update occurred. Refresh and retry.");
        }
        catch (SqlException ex)
            when (IsOnboardingSqlConflict(ex))
        {
            _db.ChangeTracker.Clear();

            return Fail<OnboardingCompletionResponse>(
                conflict,
                "A concurrent onboarding update occurred. Refresh and retry.");
        }

        catch (InvalidOperationException ex)
            when (IsOnboardingSqlConflict(ex))
        {
            _db.ChangeTracker.Clear();

            return Fail<OnboardingCompletionResponse>(
                conflict,
                "A concurrent onboarding update occurred. Refresh and retry.");
        }
    }

    private async Task<OnboardingCompletionResponse>
        BuildCompletionResponseAsync(
            OnboardingTask task,
            Guid actorUserId,
            string role,
            bool isReplay,
            CancellationToken cancellationToken)
    {
        var items = await MapTasksAsync(
            new[] { task },
            actorUserId,
            role,
            cancellationToken);

        var progress = await GetProgressAsync(
            _db.OnboardingTasks
                .AsNoTracking()
                .Where(x =>
                    x.EmployeeId == task.EmployeeId),
            cancellationToken);

        return new OnboardingCompletionResponse
        {
            Task = items.Single(),

            Progress = progress,

            IsReplay = isReplay
        };
    }

    private static bool IsOnboardingSqlConflict(
        Exception exception)
    {
        for (Exception? current = exception;
             current is not null;
             current = current.InnerException)
        {
            if (current is SqlException sql &&
                sql.Errors.Cast<SqlError>().Any(
                    x => x.Number is 1205 or 2601 or 2627))
            {
                return true;
            }
        }

        return false;
    }
}
