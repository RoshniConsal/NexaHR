using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Onboarding;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Onboarding;

public sealed partial class OnboardingService
{
    private async Task<IReadOnlyList<OnboardingTaskResponse>>
        MapTasksAsync(
            IReadOnlyList<OnboardingTask> tasks,
            Guid actorUserId,
            string role,
            CancellationToken cancellationToken)
    {
        if (tasks.Count == 0)
            return [];

        var policyVersionIds = tasks
            .Where(x => x.PolicyVersionId.HasValue)
            .Select(x => x.PolicyVersionId!.Value)
            .Distinct()
            .ToArray();

        var acknowledgementIds = tasks
            .Where(x => x.PolicyAcknowledgementId.HasValue)
            .Select(x => x.PolicyAcknowledgementId!.Value)
            .Distinct()
            .ToArray();

        var employeeIds = tasks
            .Select(x => x.EmployeeId)
            .Distinct()
            .ToArray();

        var versions = await _db.HrPolicyVersions
            .AsNoTracking()
            .Where(x => policyVersionIds.Contains(x.Id))
            .ToDictionaryAsync(
                x => x.Id,
                cancellationToken);

        var acknowledgements =
            await _db.PolicyAcknowledgements
                .AsNoTracking()
                .Where(x =>
                    acknowledgementIds.Contains(x.Id))
                .ToDictionaryAsync(
                    x => x.Id,
                    cancellationToken);

        var employees = await _db.Employees
            .AsNoTracking()
            .Where(x => employeeIds.Contains(x.Id))
            .ToDictionaryAsync(
                x => x.Id,
                cancellationToken);

        var responses =
            new List<OnboardingTaskResponse>(tasks.Count);

        foreach (var task in tasks)
        {
            versions.TryGetValue(
                task.PolicyVersionId ?? Guid.Empty,
                out var version);

            acknowledgements.TryGetValue(
                task.PolicyAcknowledgementId ?? Guid.Empty,
                out var acknowledgement);

            employees.TryGetValue(
                task.EmployeeId,
                out var employee);

            var pending =
                task.Status == OnboardingTaskStatuses.Pending;

            var isPolicy =
                task.TaskType ==
                    OnboardingTaskTypes.PolicyAcknowledgement;

            var ownsTask =
                employee is not null &&
                employee.IsActive &&
                OwnsTask(task, actorUserId, role) &&
                (
                    role == AppRoles.HRManager ||
                    employee.UserId == actorUserId
                );

            var policyVisible =
                version is not null &&
                (
                    role == AppRoles.HRManager ||
                    (
                        role == AppRoles.Employee &&
                        version.VisibleToEmployees
                    )
                );

            var canAcknowledge =
                pending &&
                isPolicy &&
                ownsTask &&
                role == AppRoles.Employee &&
                policyVisible &&
                version!.RequiresAcknowledgement &&
                task.TaskVersion == version.Version;

            var policyUrl = policyVisible
                ? $"/api/v1/policies/{version!.PolicyId:D}" +
                  $"/versions/{version.Version}"
                : null;

            var validEvidence =
                acknowledgement is not null &&
                employee is not null &&
                version is not null &&
                acknowledgement.UserId == employee.UserId &&
                acknowledgement.PolicyVersionId == version.Id;

            responses.Add(new OnboardingTaskResponse
            {
                TaskId = task.Id,

                EmployeeId = task.EmployeeId,

                ActivationId = task.ActivationId,

                TaskKey = task.TaskKey,

                TaskVersion = task.TaskVersion,

                TaskType = task.TaskType,

                Title = task.Title,

                Description = task.Description,

                OwnerRole = task.OwnerRole,

                AssignedUserId = task.AssignedUserId,

                DueDate = task.DueDate,

                Status = task.Status,

                CreatedAtUtc = DateTime.SpecifyKind(
                    task.CreatedAtUtc,
                    DateTimeKind.Utc),

                CompletedByUserId = task.CompletedByUserId,

                CompletedAtUtc = task.CompletedAtUtc.HasValue
                    ? DateTime.SpecifyKind(
                        task.CompletedAtUtc.Value,
                        DateTimeKind.Utc)
                    : null,

                CompletionNote = task.CompletionNote,

                PolicyId = policyVisible
                    ? version!.PolicyId
                    : null,

                PolicyVersionId = policyVisible
                    ? version!.Id
                    : null,

                PolicyVersion = policyVisible
                    ? version!.Version
                    : null,

                PolicyAcknowledgementId =
                    validEvidence && policyVisible
                        ? acknowledgement!.Id
                        : null,

                PolicyAcknowledgedAtUtc =
                    validEvidence && policyVisible
                        ? DateTime.SpecifyKind(
                            acknowledgement!.AcknowledgedAtUtc,
                            DateTimeKind.Utc)
                        : null,

                PolicyVersionUrl = policyUrl,

                PolicyAcknowledgementUrl = canAcknowledge
                    ? $"{policyUrl}/acknowledgements"
                    : null,

                CanComplete =
                    pending && ownsTask && !isPolicy,

                CanAcknowledgePolicy = canAcknowledge,

                RowVersion =
                    Convert.ToBase64String(task.RowVersion)
            });
        }

        return responses;
    }
}
