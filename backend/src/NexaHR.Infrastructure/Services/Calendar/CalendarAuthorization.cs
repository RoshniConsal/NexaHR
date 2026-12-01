using Microsoft.AspNetCore.Identity;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;

namespace NexaHR.Infrastructure.Services.Calendar;

internal sealed class CalendarAuthorization
{
    private readonly UserManager<ApplicationUser> _users;

    public CalendarAuthorization(
        UserManager<ApplicationUser> users)
    {
        _users = users;
    }

    public async Task<CalendarServiceResult<string>>
        AuthorizeAsync(
            Guid actorUserId,
            IReadOnlyCollection<string> allowedRoles,
            CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        if (actorUserId == Guid.Empty)
        {
            return CalendarServiceResult<string>.Fail(
                CalendarResultStatus.Unauthorized,
                "AUTH_REQUIRED",
                "Authentication is required.");
        }

        var user = await _users.FindByIdAsync(
            actorUserId.ToString());

        if (user is null ||
            !user.IsActive ||
            !user.EmailConfirmed ||
            await _users.IsLockedOutAsync(user))
        {
            return CalendarServiceResult<string>.Fail(
                CalendarResultStatus.Unauthorized,
                "INVALID_ACCOUNT",
                "The account is unavailable.");
        }

        var roles = await _users.GetRolesAsync(user);

        cancellationToken.ThrowIfCancellationRequested();

        if (roles.Count != 1)
        {
            return CalendarServiceResult<string>.Fail(
                CalendarResultStatus.Forbidden,
                "INVALID_ROLE",
                "A valid account role is required.");
        }

        var role = roles[0];

        if (role != AppRoles.CEO &&
            role != AppRoles.HRManager &&
            role != AppRoles.Employee &&
            role != AppRoles.Candidate)
        {
            return CalendarServiceResult<string>.Fail(
                CalendarResultStatus.Forbidden,
                "INVALID_ROLE",
                "The account role is invalid.");
        }

        if (!allowedRoles.Contains(role))
        {
            return CalendarServiceResult<string>.Fail(
                CalendarResultStatus.Forbidden,
                "ACCESS_DENIED",
                "Access to this operation is denied.");
        }

        return CalendarServiceResult<string>.Ok(role);
    }
}
