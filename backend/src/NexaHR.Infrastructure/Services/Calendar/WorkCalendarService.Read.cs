using NexaHR.Application.Interfaces.Audit;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Calendar;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Calendar;

public sealed partial class WorkCalendarService : IWorkCalendarService
{
    private readonly NexaHRDbContext _db;
    private readonly CalendarAuthorization _authorization;
    private readonly CalendarPolicyResolver _resolver;

    public WorkCalendarService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IAuditWriter auditWriter)
    {
        _db = db;
        _calendarAuditWriter = auditWriter
            ?? throw new ArgumentNullException(
                nameof(auditWriter));
        _authorization = new CalendarAuthorization(users);
        _resolver = new CalendarPolicyResolver(db);
    }

    // API-027: Get effective work calendar.
    public async Task<
        CalendarServiceResult<WorkCalendarResponse>>
        GetEffectiveCalendarAsync(
            Guid actorUserId,
            DateOnly? businessDate,
            CancellationToken cancellationToken = default)
    {
        var authorization =
            await _authorization.AuthorizeAsync(
                actorUserId,
                [
                    AppRoles.HRManager,
                    AppRoles.CEO,
                    AppRoles.Employee
                ],
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return CalendarServiceResult<
                WorkCalendarResponse>.Fail(
                    authorization.Status,
                    authorization.ErrorCode!,
                    authorization.Message!);
        }

        if (authorization.Data == AppRoles.Employee)
        {
            var hasActiveEmployee =
                await _db.Employees
                    .AsNoTracking()
                    .AnyAsync(
                        x => x.UserId == actorUserId &&
                             x.IsActive,
                        cancellationToken);

            if (!hasActiveEmployee)
            {
                return CalendarServiceResult<
                    WorkCalendarResponse>.Fail(
                        CalendarResultStatus.Forbidden,
                        "EMPLOYEE_PROFILE_REQUIRED",
                        "An active employee profile is required.");
            }
        }

        var requestedDate =
            businessDate ?? CalendarBusinessClock.Today;

        var version = await _resolver.GetEffectiveAsync(
            requestedDate,
            cancellationToken);

        if (version is null)
        {
            return CalendarServiceResult<
                WorkCalendarResponse>.Fail(
                    CalendarResultStatus.NotFound,
                    "CALENDAR_NOT_FOUND",
                    "No effective calendar policy was found.");
        }

        return CalendarServiceResult<
            WorkCalendarResponse>.Ok(
                CalendarResponseMapper.ToCalendar(version));
    }

    // API-029: Get calendar policy version history.
    public async Task<
        CalendarServiceResult<
            IReadOnlyList<CalendarPolicyVersionResponse>>>
        GetVersionsAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        var authorization =
            await _authorization.AuthorizeAsync(
                actorUserId,
                [AppRoles.HRManager],
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return CalendarServiceResult<
                IReadOnlyList<
                    CalendarPolicyVersionResponse>>.Fail(
                        authorization.Status,
                        authorization.ErrorCode!,
                        authorization.Message!);
        }

        var today = CalendarBusinessClock.Today;

        var versions = await _resolver.GetHistoryAsync(
            cancellationToken);

        var currentlyEffectiveId = versions
            .Where(x => x.EffectiveFrom <= today)
            .OrderByDescending(x => x.EffectiveFrom)
            .ThenByDescending(x => x.VersionNumber)
            .FirstOrDefault()?.Id;

        IReadOnlyList<CalendarPolicyVersionResponse>
            response = versions
                .Select(x =>
                    CalendarResponseMapper.ToVersion(
                        x,
                        currentlyEffectiveId))
                .ToArray();

        return CalendarServiceResult<
            IReadOnlyList<
                CalendarPolicyVersionResponse>>.Ok(response);
    }
}
