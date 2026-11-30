using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Reports;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Reports;

public sealed partial class ReportService
{
    private async Task<ReportOperationResult<ReportResponse>>
        BuildWorkforceReportAsync(
            ReportContext context,
            bool export,
            CancellationToken cancellationToken)
    {
        var filters = context.Filters;

        // Only active accounts with exactly one assigned
        // role are included in current workforce metrics.
        var activeUsers =
            from user in _db.Users.AsNoTracking()
            join membership in _db.UserRoles.AsNoTracking()
                on user.Id equals membership.UserId
            join role in _db.Roles.AsNoTracking()
                on membership.RoleId equals role.Id
            where user.IsActive
                && _db.UserRoles.Count(
                    x => x.UserId == user.Id) == 1
            select new
            {
                UserId = user.Id,
                user.FullName,
                Role = role.Name
            };

        var employees =
            from employee in _db.Employees.AsNoTracking()
            join user in activeUsers
                on employee.UserId equals user.UserId
            join department in _db.Departments.AsNoTracking()
                on employee.DepartmentId equals department.Id
            where employee.IsActive
                && user.Role == AppRoles.Employee
            select new
            {
                EmployeeId = employee.Id,
                employee.EmployeeNumber,
                user.FullName,
                employee.DepartmentId,
                DepartmentName = department.Name,
                employee.Designation,
                employee.EmploymentType,
                employee.JoiningDate
            };

        if (filters.DepartmentId.HasValue)
        {
            employees = employees.Where(
                x => x.DepartmentId ==
                    filters.DepartmentId.Value);
        }

        var employeeCount = await employees
            .CountAsync(cancellationToken);

        var hrUsers = activeUsers.Where(
            x => x.Role == AppRoles.HRManager);

        var ceoUsers = activeUsers.Where(
            x => x.Role == AppRoles.CEO);

        // HR and CEO accounts have no assumed department.
        // Do not add company-wide accounts to a filtered
        // department's headcount.
        if (filters.DepartmentId.HasValue)
        {
            hrUsers = hrUsers.Where(x => false);
            ceoUsers = ceoUsers.Where(x => false);
        }

        var hrCount = await hrUsers
            .CountAsync(cancellationToken);

        var ceoCount = await ceoUsers
            .CountAsync(cancellationToken);

        var headcount = (long)employeeCount + hrCount;

        var metrics = new List<ReportMetricResponse>
        {
            Metric(
                "activeEmployees",
                "Active employees",
                employeeCount,
                "Active employee records linked to active Employee accounts in the selected scope."),

            Metric(
                "activeHr",
                "Active HR managers",
                hrCount,
                "Active HR Manager accounts. Unassigned company-wide HR accounts are excluded when a department filter is applied."),

            Metric(
                "activeHeadcount",
                "Active workforce headcount",
                headcount,
                "Active Employees plus active HR Managers in the selected scope. CEO and Candidate accounts are excluded."),

            Metric(
                "activeCeo",
                "Active CEO accounts",
                ceoCount,
                "Active CEO accounts shown separately from workforce headcount. Excluded from department-filtered results.")
        };

        if (context.Projection == AggregateProjection)
        {
            var aggregateRows = metrics
                .Select(metric =>
                    (IReadOnlyDictionary<string, object?>)
                    new Dictionary<string, object?>
                    {
                        ["metric"] = metric.Key,
                        ["label"] = metric.Label,
                        ["value"] = metric.Value,
                        ["definition"] = metric.Definition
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

        var totalCount = checked(
            employeeCount + hrCount + ceoCount);

        if (export && totalCount > MaximumExportRows)
        {
            return Fail<ReportResponse>(
                "ValidationError",
                "Export exceeds the maximum row limit. Narrow the filters.");
        }

        var employeeRows = employees.Select(x => new
        {
            RecordId = x.EmployeeId,
            FullName = x.FullName,
            Role = AppRoles.Employee,
            EmployeeNumber = (string?)x.EmployeeNumber,
            DepartmentId = (Guid?)x.DepartmentId,
            DepartmentName = (string?)x.DepartmentName,
            Designation = (string?)x.Designation,
            EmploymentType = (string?)x.EmploymentType,
            JoiningDate = (DateOnly?)x.JoiningDate
        });

        var managementRows = hrUsers
            .Concat(ceoUsers)
            .Select(x => new
            {
                RecordId = x.UserId,
                FullName = x.FullName,
                Role = x.Role,
                EmployeeNumber = (string?)null,
                DepartmentId = (Guid?)null,
                DepartmentName = (string?)null,
                Designation = (string?)null,
                EmploymentType = (string?)null,
                JoiningDate = (DateOnly?)null
            });

        var ordered = employeeRows
            .Concat(managementRows)
            .OrderBy(x => x.Role)
            .ThenBy(x => x.FullName)
            .ThenBy(x => x.RecordId);

        var records = export
            ? await ordered
                .Take(MaximumExportRows + 1)
                .ToListAsync(cancellationToken)
            : await ordered
                .Skip(context.Offset)
                .Take(context.PageSize)
                .ToListAsync(cancellationToken);

        if (export && records.Count > MaximumExportRows)
        {
            return Fail<ReportResponse>(
                "ValidationError",
                "Export exceeds the maximum row limit. Narrow the filters.");
        }

        var rows = records
            .Select(x =>
                (IReadOnlyDictionary<string, object?>)
                new Dictionary<string, object?>
                {
                    ["recordId"] = x.RecordId,
                    ["fullName"] = x.FullName,
                    ["role"] = x.Role,
                    ["employeeNumber"] = x.EmployeeNumber,
                    ["departmentId"] = x.DepartmentId,
                    ["departmentName"] = x.DepartmentName,
                    ["designation"] = x.Designation,
                    ["employmentType"] = x.EmploymentType,
                    ["joiningDate"] = x.JoiningDate,
                    ["status"] = "Active"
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
                Column("recordId", "Record ID", "guid"),
                Column("fullName", "Full name"),
                Column("role", "Role"),
                Column("employeeNumber", "Employee number"),
                Column("departmentId", "Department ID", "guid"),
                Column("departmentName", "Department"),
                Column("designation", "Designation"),
                Column("employmentType", "Employment type"),
                Column("joiningDate", "Joining date", "date"),
                Column("status", "Status")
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
