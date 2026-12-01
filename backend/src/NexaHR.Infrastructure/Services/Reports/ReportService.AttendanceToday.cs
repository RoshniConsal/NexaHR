using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Reports;
using NexaHR.Infrastructure.Services.Attendance;

namespace NexaHR.Infrastructure.Services.Reports;

public sealed partial class ReportService
{
    private async Task<ReportOperationResult<ReportResponse>>
        BuildAttendanceReportAsync(
            ReportContext context,
            bool export,
            CancellationToken cancellationToken)
    {
        var filters = context.Filters;

        var todayOnly =
            filters.FromDate == context.Today &&
            filters.ToDate == context.Today;

        if (todayOnly)
        {
            return await BuildAttendanceTodayReportAsync(
                context,
                export,
                cancellationToken);
        }

        if (filters.Status is
            AttendanceStatusCalculator.OnApprovedLeave or
            AttendanceStatusCalculator.NotClockedIn or
            AttendanceStatusCalculator.NonWorkingDay)
        {
            return Fail<ReportResponse>(
                "ValidationError",
                "Employee-day status filters require both dates to equal the current business date.");
        }

        return await BuildAttendanceSessionReportAsync(
            context,
            export,
            cancellationToken);
    }

    private async Task<ReportOperationResult<ReportResponse>>
        BuildAttendanceTodayReportAsync(
            ReportContext context,
            bool export,
            CancellationToken cancellationToken)
    {
        var today = context.Today;
        var filters = context.Filters;

        var calendar = new AttendanceCalendarContext(_db);

        var dayResult = await calendar.ResolveDayAsync(
            today,
            cancellationToken);

        if (!dayResult.IsSuccess || dayResult.Data is null)
        {
            return Fail<ReportResponse>(
                "IntegrationPending",
                "The attendance calendar is unavailable or invalid.");
        }

        var day = dayResult.Data;

        var employeeQuery = _db.Employees
            .AsNoTracking()
            .Where(x =>
                x.IsActive &&
                x.JoiningDate <= today);

        if (filters.DepartmentId.HasValue)
        {
            var departmentId = filters.DepartmentId.Value;

            employeeQuery = employeeQuery.Where(
                x => x.DepartmentId == departmentId);
        }

        var employees = await (
            from employee in employeeQuery
            join user in _db.Users.AsNoTracking()
                on employee.UserId equals user.Id
            join department in _db.Departments.AsNoTracking()
                on employee.DepartmentId equals department.Id
            where user.IsActive
            orderby user.FullName,
                employee.EmployeeNumber,
                employee.Id
            select new
            {
                employee.Id,
                employee.EmployeeNumber,
                user.FullName,
                DepartmentName = department.Name
            })
            .ToListAsync(cancellationToken);

        var employeeIds = employees
            .Select(x => x.Id)
            .ToHashSet();

        var sessions = await _db.AttendanceSessions
            .AsNoTracking()
            .Where(x =>
                x.BusinessDate == today &&
                employeeQuery.Any(
                    employee => employee.Id == x.EmployeeId))
            .Select(x => new
            {
                x.Id,
                x.EmployeeId,
                x.ClockInAtUtc,
                x.ClockOutAtUtc,
                x.IsWorkingDay,
                x.IsLate,
                x.IsAttendanceOnApprovedLeave,
                PolicyVersion =
                    x.CalendarPolicyVersion.VersionNumber
            })
            .ToListAsync(cancellationToken);

        var sessionByEmployee = sessions
            .Where(x => employeeIds.Contains(x.EmployeeId))
            .ToDictionary(x => x.EmployeeId);

        HashSet<Guid> approvedLeaveEmployees;

        try
        {
            approvedLeaveEmployees =
                await calendar
                    .GetScopedEmployeesOnApprovedLeaveAsync(
                        today,
                        employeeIds,
                        cancellationToken);
        }
        catch (AttendanceLeaveSnapshotException)
        {
            return Fail<ReportResponse>(
                "IntegrationPending",
                "Approved leave snapshot data is inconsistent.");
        }

        var rows =
            new List<IReadOnlyDictionary<string, object?>>();

        foreach (var employee in employees)
        {
            cancellationToken.ThrowIfCancellationRequested();

            sessionByEmployee.TryGetValue(
                employee.Id,
                out var session);

            var hasAttendance = session is not null;

            var approvedLeave =
                approvedLeaveEmployees.Contains(employee.Id);

            var workingDay =
                session?.IsWorkingDay ??
                (approvedLeave || day.IsWorkingDay);

            var status =
                AttendanceStatusCalculator.ResolveStatus(
                    hasAttendance,
                    session?.ClockOutAtUtc.HasValue == true,
                    workingDay,
                    approvedLeave);

            var exception =
                AttendanceStatusCalculator
                    .HasAttendanceException(
                        hasAttendance,
                        session?.IsAttendanceOnApprovedLeave
                            ?? false,
                        approvedLeave);

            if (filters.Status is not null &&
                filters.Status != status)
            {
                continue;
            }

            rows.Add(new Dictionary<string, object?>
            {
                ["attendanceId"] = session?.Id,
                ["employeeId"] = employee.Id,
                ["employeeNumber"] = employee.EmployeeNumber,
                ["fullName"] = employee.FullName,
                ["departmentName"] = employee.DepartmentName,
                ["businessDate"] = today,
                ["clockInAtUtc"] = session is null
                    ? null
                    : DateTime.SpecifyKind(
                        session.ClockInAtUtc,
                        DateTimeKind.Utc),
                ["clockOutAtUtc"] =
                    session?.ClockOutAtUtc is DateTime clockOut
                        ? DateTime.SpecifyKind(
                            clockOut,
                            DateTimeKind.Utc)
                        : null,
                ["status"] = status,
                ["isWorkingDay"] = workingDay,
                ["isLate"] = session?.IsLate ?? false,
                ["isAttendanceOnApprovedLeave"] =
                    session?.IsAttendanceOnApprovedLeave
                        ?? false,
                ["calendarPolicyVersion"] =
                    session?.PolicyVersion ??
                    day.Policy.VersionNumber,
                ["isOnApprovedLeave"] = approvedLeave,
                ["hasAttendanceException"] = exception
            });
        }

        int CountStatus(string status) =>
            rows.Count(x =>
                Equals(x["status"], status));

        var clockedIn = CountStatus(
            AttendanceStatusCalculator.ClockedIn);

        var clockedOut = CountStatus(
            AttendanceStatusCalculator.ClockedOut);

        var onLeave = CountStatus(
            AttendanceStatusCalculator.OnApprovedLeave);

        var notClockedIn = CountStatus(
            AttendanceStatusCalculator.NotClockedIn);

        var nonWorkingDay = CountStatus(
            AttendanceStatusCalculator.NonWorkingDay);

        if (clockedIn + clockedOut + onLeave +
            notClockedIn + nonWorkingDay != rows.Count)
        {
            return Fail<ReportResponse>(
                "InternalError",
                "Attendance status totals are inconsistent.");
        }

        var metrics = new List<ReportMetricResponse>
        {
            Metric(
                "employees",
                "Employees",
                rows.Count,
                "Active joined employees in the filtered scope."),

            Metric(
                "clockedIn",
                "Clocked in",
                clockedIn,
                "Employees with an open attendance session."),

            Metric(
                "clockedOut",
                "Clocked out",
                clockedOut,
                "Employees with a completed attendance session."),

            Metric(
                "onApprovedLeave",
                "On approved leave",
                onLeave,
                "Employees whose primary status is approved leave."),

            Metric(
                "notClockedIn",
                "Not clocked in",
                notClockedIn,
                "Working-day employees without attendance or approved leave."),

            Metric(
                "nonWorkingDay",
                "Non-working day",
                nonWorkingDay,
                "Employees whose primary status is non-working day."),

            Metric(
                "late",
                "Late attendance",
                rows.Count(x => Equals(x["isLate"], true)),
                "Employees with a recorded late attendance flag."),

            Metric(
                "approvedLeaveExceptions",
                "Attendance exceptions",
                rows.Count(x =>
                    Equals(x["hasAttendanceException"], true)),
                "Attendance overlapping recorded or currently approved leave.")
        };

        if (context.Projection == AggregateProjection)
        {
            var aggregateRows = metrics.Select(x =>
                (IReadOnlyDictionary<string, object?>)
                new Dictionary<string, object?>
                {
                    ["metric"] = x.Key,
                    ["label"] = x.Label,
                    ["value"] = x.Value,
                    ["definition"] = x.Definition
                }).ToList();

            return Ok(new ReportResponse
            {
                ReportType = context.ReportType,
                Projection = context.Projection,
                AsOfUtc = context.AsOfUtc,
                Filters = filters,
                Metrics = metrics,
                Columns =
                [
                    Column("metric", "Metric"),
                    Column("label", "Label"),
                    Column("value", "Value", "number"),
                    Column("definition", "Definition")
                ],
                Rows = export
                    ? aggregateRows
                    : aggregateRows
                        .Skip(context.Offset)
                        .Take(context.PageSize)
                        .ToList(),
                Page = export ? 1 : context.Page,
                PageSize = export
                    ? aggregateRows.Count
                    : context.PageSize,
                TotalCount = aggregateRows.Count
            });
        }

        if (export && rows.Count > MaximumExportRows)
        {
            return Fail<ReportResponse>(
                "ValidationError",
                "Export exceeds the maximum row limit. Narrow the filters.");
        }

        return Ok(new ReportResponse
        {
            ReportType = context.ReportType,
            Projection = context.Projection,
            AsOfUtc = context.AsOfUtc,
            Filters = filters,
            Metrics = metrics,
            Columns =
            [
                Column("attendanceId", "Attendance ID", "guid"),
                Column("employeeId", "Employee ID", "guid"),
                Column("employeeNumber", "Employee number"),
                Column("fullName", "Full name"),
                Column("departmentName", "Department"),
                Column("businessDate", "Business date", "date"),
                Column("clockInAtUtc", "Clock-in UTC", "datetime"),
                Column("clockOutAtUtc", "Clock-out UTC", "datetime"),
                Column("status", "Status"),
                Column("isWorkingDay", "Working day", "boolean"),
                Column("isLate", "Late", "boolean"),
                Column(
                    "isAttendanceOnApprovedLeave",
                    "Recorded approved leave exception",
                    "boolean"),
                Column(
                    "calendarPolicyVersion",
                    "Calendar policy version",
                    "number"),
                Column(
                    "isOnApprovedLeave",
                    "Currently on approved leave",
                    "boolean"),
                Column(
                    "hasAttendanceException",
                    "Attendance exception",
                    "boolean")
            ],
            Rows = export
                ? rows
                : rows.Skip(context.Offset)
                    .Take(context.PageSize)
                    .ToList(),
            Page = export ? 1 : context.Page,
            PageSize = export
                ? rows.Count
                : context.PageSize,
            TotalCount = rows.Count
        });
    }
}
