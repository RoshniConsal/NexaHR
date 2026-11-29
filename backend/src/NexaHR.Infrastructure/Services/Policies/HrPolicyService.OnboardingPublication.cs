using Microsoft.EntityFrameworkCore;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Policies;

public sealed partial class HrPolicyService
{
    private async Task StagePublishedPolicyTasksAsync(
        HrPolicyVersion version,
        Guid actorUserId,
        DateTime now,
        CancellationToken cancellationToken)
    {
        if (!version.VisibleToEmployees ||
            !version.RequiresAcknowledgement)
        {
            return;
        }

        if (_db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Policy task creation requires a transaction.");
        }

        var taskKey = $"policy-{version.PolicyId:N}";

        var employees = await (
            from employee in _db.Employees.AsNoTracking()

            join activation in
                _db.EmployeeActivations.AsNoTracking()

                on employee.Id equals activation.EmployeeId

            join user in _db.Users.AsNoTracking()

                on employee.UserId equals user.Id

            where employee.IsActive &&
                  user.IsActive &&
                  user.EmailConfirmed &&
                  activation.CandidateUserId ==
                      employee.UserId

            where _db.OnboardingTasks.Any(task =>
                task.EmployeeId == employee.Id &&
                task.ActivationId == activation.Id &&
                task.Status ==
                    OnboardingTaskStatuses.Pending)

            where !_db.OnboardingTasks.Any(task =>
                task.EmployeeId == employee.Id &&
                task.TaskKey == taskKey &&
                task.TaskVersion == version.Version)

            select new
            {
                EmployeeId = employee.Id,

                employee.UserId,

                employee.JoiningDate,

                ActivationId = activation.Id
            }
        ).ToListAsync(cancellationToken);

        var zone = TimeZoneInfo.FindSystemTimeZoneById(
            "Asia/Colombo");

        var today = DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeFromUtc(
                now,
                zone));

        foreach (var employee in employees)
        {
            var dueDate = employee.JoiningDate > today
                ? employee.JoiningDate
                : today.AddDays(7);

            _db.OnboardingTasks.Add(
                new OnboardingTask
                {
                    EmployeeId = employee.EmployeeId,

                    ActivationId = employee.ActivationId,

                    TaskKey = taskKey,

                    TaskVersion = version.Version,

                    TaskType =
                        OnboardingTaskTypes.PolicyAcknowledgement,

                    Title =
                        $"Acknowledge policy version {version.Version}",

                    Description =
                        "Read and acknowledge the exact published policy version.",

                    OwnerRole =
                        OnboardingTaskOwners.Employee,

                    AssignedUserId = employee.UserId,

                    PolicyVersionId = version.Id,

                    DueDate = dueDate,

                    Status =
                        OnboardingTaskStatuses.Pending,

                    CreatedByUserId = actorUserId,

                    CreatedAtUtc = now
                });
        }
    }
}
