using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Jira;

public sealed class JiraAuthorization
{
    private readonly UserManager<ApplicationUser> _users;
    private readonly NexaHRDbContext _db;
    private readonly JiraIntegrationPermission _permission;

    public JiraAuthorization(
        UserManager<ApplicationUser> users,
        NexaHRDbContext db,
        JiraIntegrationPermission permission)
    {
        _users = users;
        _db = db;
        _permission = permission;
    }

    public sealed record AuthorizationResult(
        bool Allowed,
        int StatusCode,
        string? ErrorCode,
        Guid? UserId,
        string? Role,
        Guid? EmployeeId,
        bool HasIntegrationPermission);

    public Task<AuthorizationResult>
        AuthorizeConnectionReadAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        return AuthorizeAsync(
            actorUserId,
            allowHrManager: true,
            allowEmployee: false,
            requireIntegrationPermission: false,
            cancellationToken: cancellationToken);
    }

    public Task<AuthorizationResult>
        AuthorizeManagementAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        return AuthorizeAsync(
            actorUserId,
            allowHrManager: true,
            allowEmployee: false,
            requireIntegrationPermission: true,
            cancellationToken: cancellationToken);
    }

    public Task<AuthorizationResult>
        AuthorizeTaskAccessAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        return AuthorizeAsync(
            actorUserId,
            allowHrManager: true,
            allowEmployee: true,
            requireIntegrationPermission: false,
            cancellationToken: cancellationToken);
    }

    private async Task<AuthorizationResult>
        AuthorizeAsync(
            Guid actorUserId,
            bool allowHrManager,
            bool allowEmployee,
            bool requireIntegrationPermission,
            CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();

        if (actorUserId == Guid.Empty)
        {
            return Denied(401, "AUTH_REQUIRED");
        }

        var user = await _users.FindByIdAsync(
            actorUserId.ToString());

        if (user is null ||
            !user.IsActive ||
            !user.EmailConfirmed ||
            await _users.IsLockedOutAsync(user))
        {
            return Denied(401, "INVALID_ACCOUNT");
        }

        var roles = await _users.GetRolesAsync(user);

        cancellationToken.ThrowIfCancellationRequested();

        if (roles.Count != 1)
        {
            return Denied(403, "INVALID_ROLE");
        }

        var role = roles[0];

        if (role == AppRoles.HRManager &&
            allowHrManager)
        {
            var granted =
                _permission.IsGranted(user.Id);

            if (requireIntegrationPermission &&
                !granted)
            {
                return Denied(
                    403,
                    JiraErrorCodes
                        .IntegrationPermissionRequired);
            }

            return new AuthorizationResult(
                true,
                200,
                null,
                user.Id,
                role,
                null,
                granted);
        }

        if (role == AppRoles.Employee &&
            allowEmployee &&
            !requireIntegrationPermission)
        {
            var employee = await _db.Employees
                .AsNoTracking()
                .Where(x =>
                    x.UserId == user.Id &&
                    x.IsActive)
                .Select(x => new { x.Id })
                .SingleOrDefaultAsync(
                    cancellationToken);

            if (employee is null)
            {
                return Denied(
                    403,
                    JiraErrorCodes.EmployeeInactive);
            }

            return new AuthorizationResult(
                true,
                200,
                null,
                user.Id,
                role,
                employee.Id,
                false);
        }

        return Denied(
            403,
            JiraErrorCodes.Forbidden);
    }

    private static AuthorizationResult Denied(
        int statusCode,
        string errorCode)
    {
        return new AuthorizationResult(
            false,
            statusCode,
            errorCode,
            null,
            null,
            null,
            false);
    }
}
