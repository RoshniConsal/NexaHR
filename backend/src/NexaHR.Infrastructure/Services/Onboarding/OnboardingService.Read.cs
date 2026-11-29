using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Onboarding;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Onboarding;

public sealed partial class OnboardingService
{
    // API-114: Role-scoped onboarding list and progress.
    public async Task<
        OnboardingOperationResult<OnboardingListResponse>>
        GetOnboardingAsync(
            Guid actorUserId,
            OnboardingListQuery query,
            CancellationToken cancellationToken = default)
    {
        var role = await GetActorRoleAsync(actorUserId);

        if (role is null)
        {
            return Fail<OnboardingListResponse>(
                "Forbidden",
                "Onboarding access is not permitted.");
        }

        if (query.Page < 1 ||
            query.PageSize < 1 ||
            query.PageSize > 100 ||
            ((long)query.Page - 1) * query.PageSize >
                int.MaxValue)
        {
            return Fail<OnboardingListResponse>(
                "ValidationError",
                "Invalid pagination.");
        }

        if (query.EmployeeId == Guid.Empty ||
            query.DepartmentId == Guid.Empty)
        {
            return Fail<OnboardingListResponse>(
                "ValidationError",
                "Invalid filter identifier.");
        }

        var status = query.Status?.Trim();

        if (!string.IsNullOrEmpty(status) &&
            status != OnboardingTaskStatuses.Pending &&
            status != OnboardingTaskStatuses.Completed)
        {
            return Fail<OnboardingListResponse>(
                "ValidationError",
                "Invalid onboarding status.");
        }

        var ownerRole = query.OwnerRole?.Trim();

        if (!string.IsNullOrEmpty(ownerRole) &&
            ownerRole != AppRoles.Employee &&
            ownerRole != AppRoles.HRManager)
        {
            return Fail<OnboardingListResponse>(
                "ValidationError",
                "Invalid task owner role.");
        }

        var employees = ScopedEmployees(
            actorUserId,
            role);

        if (query.EmployeeId.HasValue)
        {
            employees = employees.Where(x =>
                x.Id == query.EmployeeId.Value);
        }

        if (query.DepartmentId.HasValue)
        {
            employees = employees.Where(x =>
                x.DepartmentId == query.DepartmentId.Value);
        }

        var employeeIds = employees.Select(x => x.Id);

        var scopedTasks = _db.OnboardingTasks
            .AsNoTracking()
            .Where(x => employeeIds.Contains(x.EmployeeId));

        // Progress represents the employee/department scope,
        // not just the current page or status filter.
        var progress = await GetProgressAsync(
            scopedTasks,
            cancellationToken);

        var filteredTasks = scopedTasks;

        if (!string.IsNullOrEmpty(status))
        {
            filteredTasks = filteredTasks.Where(x =>
                x.Status == status);
        }

        if (!string.IsNullOrEmpty(ownerRole))
        {
            filteredTasks = filteredTasks.Where(x =>
                x.OwnerRole == ownerRole);
        }

        var totalCount = await filteredTasks.CountAsync(
            cancellationToken);

        var offset = (int)(
            ((long)query.Page - 1) * query.PageSize);

        var tasks = await filteredTasks
            .OrderBy(x => x.DueDate)
            .ThenBy(x => x.EmployeeId)
            .ThenBy(x => x.TaskKey)
            .ThenBy(x => x.TaskVersion)
            .ThenBy(x => x.Id)
            .Skip(offset)
            .Take(query.PageSize)
            .ToListAsync(cancellationToken);

        var items = await MapTasksAsync(
            tasks,
            actorUserId,
            role,
            cancellationToken);

        return Ok(new OnboardingListResponse
        {
            Items = items,

            Progress = progress,

            Page = query.Page,

            PageSize = query.PageSize,

            TotalCount = totalCount
        });
    }

    // API-115: Employee checklist and retained task history.
    public async Task<
        OnboardingOperationResult<EmployeeOnboardingResponse>>
        GetEmployeeOnboardingAsync(
            Guid actorUserId,
            Guid employeeId,
            CancellationToken cancellationToken = default)
    {
        var role = await GetActorRoleAsync(actorUserId);

        if (role is null)
        {
            return Fail<EmployeeOnboardingResponse>(
                "Forbidden",
                "Onboarding access is not permitted.");
        }

        if (employeeId == Guid.Empty)
        {
            return Fail<EmployeeOnboardingResponse>(
                "ValidationError",
                "Invalid employee identifier.");
        }

        var employee = await ScopedEmployees(
                actorUserId,
                role)
            .SingleOrDefaultAsync(
                x => x.Id == employeeId,
                cancellationToken);

        if (employee is null)
        {
            return Fail<EmployeeOnboardingResponse>(
                "NotFound",
                "Employee not found.");
        }

        var fullName = await _db.Users
            .AsNoTracking()
            .Where(x => x.Id == employee.UserId)
            .Select(x => x.FullName)
            .SingleOrDefaultAsync(cancellationToken);

        if (fullName is null)
        {
            return Fail<EmployeeOnboardingResponse>(
                "Conflict",
                "Employee identity is unavailable.");
        }

        var tasks = await _db.OnboardingTasks
            .AsNoTracking()
            .Where(x => x.EmployeeId == employee.Id)
            .OrderBy(x => x.DueDate)
            .ThenBy(x => x.TaskKey)
            .ThenBy(x => x.TaskVersion)
            .ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);

        var today = TodayInSriLanka();

        var progress = CreateProgress(
            tasks.Count,

            tasks.Count(x =>
                x.Status ==
                    OnboardingTaskStatuses.Completed),

            tasks.Count(x =>
                x.Status ==
                    OnboardingTaskStatuses.Pending &&
                x.DueDate < today));

        var items = await MapTasksAsync(
            tasks,
            actorUserId,
            role,
            cancellationToken);

        return Ok(new EmployeeOnboardingResponse
        {
            EmployeeId = employee.Id,

            EmployeeNumber = employee.EmployeeNumber,

            FullName = fullName,

            DepartmentId = employee.DepartmentId,

            JoiningDate = employee.JoiningDate,

            Progress = progress,

            Tasks = items
        });
    }
}
