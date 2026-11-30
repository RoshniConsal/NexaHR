using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Reports;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Services.Attendance;

namespace NexaHR.Infrastructure.Services.Reports;

public sealed partial class ReportService
{
    private static readonly string[] AttendanceReportStatuses =
    [
        AttendanceStatusCalculator.ClockedIn,
        AttendanceStatusCalculator.ClockedOut,
        AttendanceStatusCalculator.Incomplete,
        AttendanceStatusCalculator.OnApprovedLeave,
        AttendanceStatusCalculator.NotClockedIn,
        AttendanceStatusCalculator.NonWorkingDay
    ];

    private async Task<ReportOperationResult<ReportResponse>>
        BuildAttendanceSessionReportAsync(
            ReportContext context,
            bool export,
            CancellationToken cancellationToken)
    {
        var filters = context.Filters;

        IQueryable<AttendanceSession> records =
            _db.AttendanceSessions.AsNoTracking();

        if (filters.DepartmentId.HasValue)
        {
            var departmentId = filters.DepartmentId.Value;

            records = records.Where(
                x => x.Employee.DepartmentId == departmentId);
        }

        if (filters.FromDate.HasValue)
        {
            var fromDate = filters.FromDate.Value;

            records = records.Where(
                x => x.BusinessDate >= fromDate);
        }

        if (filters.ToDate.HasValue)
        {
            var toDate = filters.ToDate.Value;

            records = records.Where(
                x => x.BusinessDate <= toDate);
        }

        var today = context.Today;

        records = filters.Status switch
        {
            AttendanceStatusCalculator.ClockedOut =>
                records.Where(x => x.ClockOutAtUtc != null),

            AttendanceStatusCalculator.ClockedIn =>
                records.Where(
                    x => x.ClockOutAtUtc == null &&
                         x.BusinessDate >= today),

            AttendanceStatusCalculator.Incomplete =>
                records.Where(
                    x => x.ClockOutAtUtc == null &&
                         x.BusinessDate < today),

            _ => records
        };

        var totalCount = await records.CountAsync(
            cancellationToken);

        var clockedOut = await records.CountAsync(
            x => x.ClockOutAtUtc != null,
            cancellationToken);

        var clockedIn = await records.CountAsync(
            x => x.ClockOutAtUtc == null &&
                 x.BusinessDate >= today,
            cancellationToken);

        var incomplete = await records.CountAsync(
            x => x.ClockOutAtUtc == null &&
                 x.BusinessDate < today,
            cancellationToken);

        var late = await records.CountAsync(
            x => x.IsLate,
            cancellationToken);

        var leaveExceptions = await records.CountAsync(
            x => x.IsAttendanceOnApprovedLeave,
            cancellationToken);

        var nonWorkingDaySessions =
            await records.CountAsync(
                x => !x.IsWorkingDay,
                cancellationToken);

        var distinctEmployees = await records
            .Select(x => x.EmployeeId)
            .Distinct()
            .CountAsync(cancellationToken);

        var metrics = new List<ReportMetricResponse>
        {
            Metric(
                "attendanceSessions",
                "Attendance sessions",
                totalCount,
                "Recorded attendance sessions in the selected scope."),

            Metric(
                "employeesWithAttendance",
                "Employees with attendance",
                distinctEmployees,
                "Distinct employees with recorded sessions."),

            Metric(
                "clockedIn",
                "Clocked in",
                clockedIn,
                "Open sessions not earlier than the current business date."),

            Metric(
                "clockedOut",
                "Clocked out",
                clockedOut,
                "Sessions with a recorded clock-out."),

            Metric(
                "incomplete",
                "Incomplete sessions",
                incomplete,
                "Open sessions earlier than the current business date."),

            Metric(
                "late",
                "Late attendance",
                late,
                "Sessions marked late under their recorded calendar policy."),

            Metric(
                "approvedLeaveExceptions",
                "Recorded approved leave exceptions",
                leaveExceptions,
                "Sessions carrying the approved-leave exception flag."),

            Metric(
                "nonWorkingDaySessions",
                "Non-working day sessions",
                nonWorkingDaySessions,
                "Sessions recorded on a non-working day.")
        };

        if (context.Projection == AggregateProjection)
        {
            var aggregateRows = metrics
                .Select(x =>
                    (IReadOnlyDictionary<string, object?>)
                    new Dictionary<string, object?>
                    {
                        ["metric"] = x.Key,
                        ["label"] = x.Label,
                        ["value"] = x.Value,
                        ["definition"] = x.Definition
                    })
                .ToList();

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

        if (export && totalCount > MaximumExportRows)
        {
            return Fail<ReportResponse>(
                "ValidationError",
                "Export exceeds the maximum row limit. Narrow the filters.");
        }

        var ordered =
            from session in records
            join user in _db.Users.AsNoTracking()
                on session.Employee.UserId equals user.Id
            join department in _db.Departments.AsNoTracking()
                on session.Employee.DepartmentId equals department.Id
            orderby session.BusinessDate descending,
                session.ClockInAtUtc descending,
                session.Id
            select new
            {
                session.Id,
                session.EmployeeId,
                session.Employee.EmployeeNumber,
                user.FullName,
                DepartmentName = department.Name,
                session.BusinessDate,
                session.ClockInAtUtc,
                session.ClockOutAtUtc,
                session.IsWorkingDay,
                session.IsLate,
                session.IsAttendanceOnApprovedLeave,
                CalendarPolicyVersion =
                    session.CalendarPolicyVersion.VersionNumber
            };

        var pageRecords = export
            ? await ordered
                .Take(MaximumExportRows + 1)
                .ToListAsync(cancellationToken)
            : await ordered
                .Skip(context.Offset)
                .Take(context.PageSize)
                .ToListAsync(cancellationToken);

        if (export && pageRecords.Count > MaximumExportRows)
        {
            return Fail<ReportResponse>(
                "ValidationError",
                "Export exceeds the maximum row limit. Narrow the filters.");
        }

        var rows = pageRecords
            .Select(x =>
                (IReadOnlyDictionary<string, object?>)
                new Dictionary<string, object?>
                {
                    ["attendanceId"] = x.Id,
                    ["employeeId"] = x.EmployeeId,
                    ["employeeNumber"] = x.EmployeeNumber,
                    ["fullName"] = x.FullName,
                    ["departmentName"] = x.DepartmentName,
                    ["businessDate"] = x.BusinessDate,
                    ["clockInAtUtc"] = DateTime.SpecifyKind(
                        x.ClockInAtUtc,
                        DateTimeKind.Utc),
                    ["clockOutAtUtc"] =
                        x.ClockOutAtUtc is DateTime clockOut
                            ? DateTime.SpecifyKind(
                                clockOut,
                                DateTimeKind.Utc)
                            : null,
                    ["status"] =
                        AttendanceStatusCalculator.ResolveSessionStatus(
                            x.BusinessDate,
                            today,
                            x.ClockOutAtUtc.HasValue),
                    ["isWorkingDay"] = x.IsWorkingDay,
                    ["isLate"] = x.IsLate,
                    ["isAttendanceOnApprovedLeave"] =
                        x.IsAttendanceOnApprovedLeave,
                    ["calendarPolicyVersion"] =
                        x.CalendarPolicyVersion
                })
            .ToList();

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
                    "number")
            ],
            Rows = rows,
            Page = export ? 1 : context.Page,
            PageSize = export
                ? rows.Count
                : context.PageSize,
            TotalCount = totalCount
        });
    }
}
