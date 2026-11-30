using NexaHR.Application.Interfaces.Audit;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Calendar;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Calendar;

public sealed partial class HolidayService : IHolidayService
{
    private readonly NexaHRDbContext _db;
    private readonly CalendarAuthorization _authorization;
    private readonly CalendarPolicyResolver _resolver;

    public HolidayService(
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

    // API-031
    public async Task<CalendarServiceResult<
        IReadOnlyList<HolidayResponse>>> GetHolidaysAsync(
        Guid actorUserId,
        int year,
        CancellationToken cancellationToken = default)
    {
        var authorization =
            await _authorization.AuthorizeAsync(
                actorUserId,
                new[]
                {
                    AppRoles.HRManager,
                    AppRoles.Employee
                },
                cancellationToken);

        if (!authorization.IsSuccess)
        {
            return CalendarServiceResult<
                IReadOnlyList<HolidayResponse>>.Fail(
                    authorization.Status,
                    authorization.ErrorCode!,
                    authorization.Message!);
        }

        if (authorization.Data == AppRoles.Employee)
        {
            var hasProfile = await _db.Employees
                .AsNoTracking()
                .AnyAsync(
                    x => x.UserId == actorUserId &&
                         x.IsActive,
                    cancellationToken);

            if (!hasProfile)
            {
                return CalendarServiceResult<
                    IReadOnlyList<HolidayResponse>>.Fail(
                        CalendarResultStatus.Forbidden,
                        "EMPLOYEE_PROFILE_REQUIRED",
                        "An active employee profile is required.");
            }
        }

        if (year < 1 || year > 9999)
        {
            return CalendarServiceResult<
                IReadOnlyList<HolidayResponse>>.Fail(
                    CalendarResultStatus.ValidationError,
                    "INVALID_YEAR",
                    "A valid calendar year is required.");
        }

        var start = new DateOnly(year, 1, 1);
        var end = new DateOnly(year, 12, 31);

        var versions = (await _resolver.GetHistoryAsync(
                cancellationToken))
            .Where(x => x.EffectiveFrom <= end)
            .OrderByDescending(x => x.EffectiveFrom)
            .ThenByDescending(x => x.VersionNumber)
            .ToArray();

        var results = new List<HolidayResponse>();

        for (var day = start.DayNumber;
             day <= end.DayNumber;
             day++)
        {
            cancellationToken.ThrowIfCancellationRequested();

            var date = DateOnly.FromDayNumber(day);

            var policy = versions.FirstOrDefault(
                x => x.EffectiveFrom <= date);

            if (policy is null)
            {
                return CalendarServiceResult<
                    IReadOnlyList<HolidayResponse>>.Fail(
                        CalendarResultStatus.Conflict,
                        "CALENDAR_POLICY_MISSING",
                        "An effective calendar policy is missing.");
            }

            foreach (var holiday in policy.Holidays
                .Where(x => x.HolidayDate == date))
            {
                results.Add(
                    CalendarResponseMapper.ToHoliday(
                        holiday, policy));
            }
        }

        return CalendarServiceResult<
            IReadOnlyList<HolidayResponse>>.Ok(
                results.AsReadOnly());
    }
}
