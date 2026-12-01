using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Onboarding;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Onboarding;

public sealed partial class OnboardingService
{
    private readonly NexaHRDbContext _db;

    private readonly UserManager<ApplicationUser> _users;

    private readonly IAuditWriter _audit;

    public OnboardingService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IAuditWriter audit)
    {
        _db = db;
        _users = users;
        _audit = audit;
    }

    private async Task<string?> GetActorRoleAsync(
        Guid actorUserId)
    {
        if (actorUserId == Guid.Empty)
            return null;

        var user = await _users.FindByIdAsync(
            actorUserId.ToString());

        if (user is null ||
            !user.IsActive ||
            !user.EmailConfirmed ||
            await _users.IsLockedOutAsync(user))
        {
            return null;
        }

        var roles = await _users.GetRolesAsync(user);

        if (roles.Count != 1)
            return null;

        return roles[0] is
            AppRoles.HRManager or AppRoles.Employee
                ? roles[0]
                : null;
    }

    private IQueryable<Employee> ScopedEmployees(
        Guid actorUserId,
        string role)
    {
        var query = _db.Employees.AsNoTracking();

        if (role == AppRoles.HRManager)
            return query;

        if (role == AppRoles.Employee)
        {
            return query.Where(x =>
                x.UserId == actorUserId &&
                x.IsActive);
        }

        return query.Where(x => false);
    }

    private static bool OwnsTask(
        OnboardingTask task,
        Guid actorUserId,
        string role)
    {
        if (task.OwnerRole != role)
            return false;

        if (role == AppRoles.Employee)
        {
            return task.AssignedUserId == actorUserId;
        }

        if (role == AppRoles.HRManager)
        {
            return task.AssignedUserId is null ||
                   task.AssignedUserId == actorUserId;
        }

        return false;
    }

    private static DateOnly TodayInSriLanka()
    {
        var zone = TimeZoneInfo.FindSystemTimeZoneById(
            "Asia/Colombo");

        return DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeFromUtc(
                DateTime.UtcNow,
                zone));
    }

    private static bool TryParseRowVersion(
        string? value,
        out byte[] rowVersion)
    {
        rowVersion = [];

        if (string.IsNullOrWhiteSpace(value))
            return false;

        try
        {
            rowVersion = Convert.FromBase64String(value);

            return rowVersion.Length == 8 &&
                   Convert.ToBase64String(rowVersion) == value;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static OnboardingOperationResult<T> Ok<T>(
        T data,
        string message = "Success")
    {
        return new OnboardingOperationResult<T>(
            true,
            "Success",
            message,
            data);
    }

    private static OnboardingOperationResult<T> Fail<T>(
        string code,
        string message)
    {
        return new OnboardingOperationResult<T>(
            false,
            code,
            message);
    }

    private static OnboardingProgressResponse CreateProgress(
        int total,
        int completed,
        int overdue)
    {
        return new OnboardingProgressResponse
        {
            TotalTasks = total,

            CompletedTasks = completed,

            PendingTasks = total - completed,

            OverdueTasks = overdue,

            CompletionPercentage = total == 0
                ? 0
                : Math.Round(
                    completed * 100m / total,
                    2),

            IsComplete =
                total > 0 && completed == total
        };
    }

    private async Task<OnboardingProgressResponse>
        GetProgressAsync(
            IQueryable<OnboardingTask> query,
            CancellationToken cancellationToken)
    {
        var today = TodayInSriLanka();

        var counts = await query
            .GroupBy(x => 1)
            .Select(group => new
            {
                Total = group.Count(),

                Completed = group.Count(x =>
                    x.Status ==
                        OnboardingTaskStatuses.Completed),

                Overdue = group.Count(x =>
                    x.Status ==
                        OnboardingTaskStatuses.Pending &&
                    x.DueDate < today)
            })
            .SingleOrDefaultAsync(cancellationToken);

        return counts is null
            ? CreateProgress(0, 0, 0)
            : CreateProgress(
                counts.Total,
                counts.Completed,
                counts.Overdue);
    }
}
