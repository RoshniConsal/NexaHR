using Microsoft.EntityFrameworkCore;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Domain.Rules.Calendar;
using NexaHR.Domain.Rules.Leave;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Calendar;

namespace NexaHR.Infrastructure.Services.Attendance;

internal sealed record AttendanceDayContext(
    DateOnly BusinessDate,
    CalendarPolicyVersion Policy,
    bool IsWorkingDay);

internal sealed class AttendanceCalendarContext
{
    private readonly NexaHRDbContext _db;

    private readonly CalendarPolicyResolver _resolver;

    private static readonly TimeZoneInfo BusinessZone =
        TimeZoneInfo.FindSystemTimeZoneById(
            CalendarDefaults.BusinessTimeZone);

    internal AttendanceCalendarContext(
        NexaHRDbContext db)
    {
        _db = db;
        _resolver = new CalendarPolicyResolver(db);
    }

    internal static DateOnly GetBusinessDate(
        DateTimeOffset timestamp)
    {
        return CalendarBusinessClock.GetBusinessDate(
            timestamp);
    }

    internal async Task<
        AttendanceServiceResult<AttendanceDayContext>>
        ResolveDayAsync(
            DateOnly businessDate,
            CancellationToken cancellationToken = default)
    {
        var policy = await _resolver.GetEffectiveAsync(
            businessDate,
            cancellationToken);

        if (policy is null)
        {
            return AttendanceServiceResult<
                AttendanceDayContext>.Fail(
                    AttendanceResultStatus.Conflict,
                    "ATTENDANCE_CALENDAR_UNAVAILABLE",
                    "No effective attendance calendar is configured.");
        }

        if (policy.BusinessTimeZone !=
                CalendarDefaults.BusinessTimeZone ||
            !CalendarDefaults.IsValidWorkingDaysMask(
                policy.WorkingDaysMask))
        {
            return AttendanceServiceResult<
                AttendanceDayContext>.Fail(
                    AttendanceResultStatus.Conflict,
                    "ATTENDANCE_CALENDAR_INVALID",
                    "The effective attendance calendar is invalid.");
        }

        var isWorkingDay =
            CalendarCalculation.IsWorkingDay(
                policy,
                businessDate);

        return AttendanceServiceResult<
            AttendanceDayContext>.Ok(
                new AttendanceDayContext(
                    businessDate,
                    policy,
                    isWorkingDay));
    }

    internal static bool IsLate(
        AttendanceDayContext context,
        DateTimeOffset clockInTimestamp)
    {
        if (GetBusinessDate(clockInTimestamp) !=
            context.BusinessDate)
        {
            throw new InvalidOperationException(
                "Clock-in timestamp and business date do not match.");
        }

        if (!context.IsWorkingDay)
        {
            return false;
        }

        var localTime = TimeZoneInfo.ConvertTime(
            clockInTimestamp,
            BusinessZone);

        var clockInTime =
            TimeOnly.FromDateTime(localTime.DateTime);

        var threshold =
            CalendarCalculation.GetLateThreshold(
                context.Policy);

        return clockInTime > threshold;
    }

    internal async Task<bool> IsOnApprovedLeaveAsync(
        Guid employeeId,
        DateOnly businessDate,
        CancellationToken cancellationToken = default)
    {
        if (employeeId == Guid.Empty)
        {
            throw new ArgumentException(
                "Employee ID is required.",
                nameof(employeeId));
        }

        var employees =
            await ReadApprovedLeaveEmployeesAsync(
                businessDate,
                employeeId,
                cancellationToken);

        return employees.Contains(employeeId);
    }

    internal Task<HashSet<Guid>>
        GetEmployeesOnApprovedLeaveAsync(
            DateOnly businessDate,
            CancellationToken cancellationToken = default)
    {
        return ReadApprovedLeaveEmployeesAsync(
            businessDate,
            null,
            cancellationToken);
    }

    internal Task<HashSet<Guid>>
        GetScopedEmployeesOnApprovedLeaveAsync(
            DateOnly businessDate,
            IReadOnlyCollection<Guid> employeeIds,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(employeeIds);

        if (employeeIds.Count == 0)
        {
            return Task.FromResult(new HashSet<Guid>());
        }

        return ReadApprovedLeaveEmployeesAsync(
            businessDate,
            null,
            cancellationToken,
            employeeIds);
    }

    private async Task<HashSet<Guid>>
        ReadApprovedLeaveEmployeesAsync(
            DateOnly businessDate,
            Guid? employeeId,
            CancellationToken cancellationToken,
            IReadOnlyCollection<Guid>? scopedEmployeeIds = null)
    {
        var requestsQuery = _db.LeaveRequests
            .AsNoTracking()
            .Where(request =>
                request.Status == LeaveStatuses.Approved &&
                request.StartDate <= businessDate &&
                request.EndDate >= businessDate);

        if (employeeId.HasValue)
        {
            requestsQuery = requestsQuery.Where(
                request =>
                    request.EmployeeId == employeeId.Value);
        }

        if (scopedEmployeeIds is not null)
        {
            var ids = scopedEmployeeIds.ToArray();

            requestsQuery = requestsQuery.Where(
                request => ids.Contains(request.EmployeeId));
        }

        var approvedRequests = await requestsQuery
            .Select(request => new
            {
                request.Id,
                request.EmployeeId,
                request.StartDate,
                request.EndDate,
                request.RequestedDays,

                Snapshot = _db.LeaveDecisions
                    .Where(decision =>
                        decision.LeaveRequestId == request.Id &&
                        decision.Decision == LeaveStatuses.Approved)
                    .Select(decision =>
                        decision.LeaveCalculationSnapshot)
                    .FirstOrDefault()
            })
            .ToListAsync(cancellationToken);

        var approvedEmployees = new HashSet<Guid>();

        foreach (var request in approvedRequests)
        {
            cancellationToken.ThrowIfCancellationRequested();

            var snapshot = request.Snapshot;

            if (snapshot is null ||
                snapshot.LeaveRequestId != request.Id ||
                snapshot.StartDate != request.StartDate ||
                snapshot.EndDate != request.EndDate ||
                snapshot.CalculatedDays != request.RequestedDays ||
                snapshot.CalculatedDays <= 0)
            {
                throw new AttendanceLeaveSnapshotException(
                    "Approved leave calculation snapshot " +
                    "is missing or inconsistent.");
            }

            LeaveCalculationDetails details;

            try
            {
                details =
                    LeaveCalculationDetailsCodec.Deserialize(
                        snapshot.CalculationDetailsJson,
                        snapshot.StartDate,
                        snapshot.EndDate,
                        snapshot.CalculatedDays);
            }
            catch (Exception exception)
                when (exception is InvalidOperationException
                    or ArgumentException)
            {
                throw new AttendanceLeaveSnapshotException(
                    exception.Message,
                    exception);
            }

            if (details.Days[0].CalendarPolicyVersionId !=
                snapshot.CalendarPolicyVersionId)
            {
                throw new AttendanceLeaveSnapshotException(
                    "Approved leave calendar policy " +
                    "reference is inconsistent.");
            }

            var dayIndex =
                businessDate.DayNumber -
                snapshot.StartDate.DayNumber;

            var approvedDay = details.Days[dayIndex];

            if (approvedDay.IsWorkingDay)
            {
                approvedEmployees.Add(
                    request.EmployeeId);
            }
        }

        return approvedEmployees;
    }
}


internal sealed class AttendanceLeaveSnapshotException
    : InvalidOperationException
{
    internal AttendanceLeaveSnapshotException(
        string message,
        Exception? innerException = null)
        : base(message, innerException)
    {
    }
}
