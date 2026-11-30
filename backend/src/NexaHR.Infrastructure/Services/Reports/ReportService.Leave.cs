using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Reports;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Rules.Leave;

namespace NexaHR.Infrastructure.Services.Reports;

public sealed partial class ReportService
{
    private static readonly string[] LeaveReportStatuses =
    [
        LeaveStatuses.Pending,
        LeaveStatuses.Approved,
        LeaveStatuses.Rejected,
        LeaveStatuses.Cancelled
    ];

    private async Task<ReportOperationResult<ReportResponse>>
        BuildLeaveReportAsync(
            ReportContext context,
            bool export,
            CancellationToken cancellationToken)
    {
        var filters = context.Filters;

        var requests = _db.LeaveRequests.AsNoTracking();

        if (filters.DepartmentId.HasValue)
        {
            var departmentId = filters.DepartmentId.Value;

            requests = requests.Where(
                x => x.Employee.DepartmentId == departmentId);
        }

        if (filters.FromDate.HasValue)
        {
            var fromDate = filters.FromDate.Value;

            requests = requests.Where(
                x => x.EndDate >= fromDate);
        }

        if (filters.ToDate.HasValue)
        {
            var toDate = filters.ToDate.Value;

            requests = requests.Where(
                x => x.StartDate <= toDate);
        }

        if (filters.Status is not null)
        {
            requests = requests.Where(
                x => x.Status == filters.Status);
        }

        var totalCount = await requests.CountAsync(
            cancellationToken);

        var pending = await requests.CountAsync(
            x => x.Status == LeaveStatuses.Pending,
            cancellationToken);

        var approved = await requests.CountAsync(
            x => x.Status == LeaveStatuses.Approved,
            cancellationToken);

        var rejected = await requests.CountAsync(
            x => x.Status == LeaveStatuses.Rejected,
            cancellationToken);

        var cancelled = await requests.CountAsync(
            x => x.Status == LeaveStatuses.Cancelled,
            cancellationToken);

        if ((long)pending + approved +
            rejected + cancelled != totalCount)
        {
            return Fail<ReportResponse>(
                "InternalError",
                "Leave status totals are inconsistent.");
        }

        var paidRequests = await requests.CountAsync(
            x => x.IsPaidSnapshot,
            cancellationToken);

        var pendingCancellations = await requests.CountAsync(
            x => x.Status == LeaveStatuses.Approved &&
                _db.LeaveCancellationRequests.Any(
                    c => c.LeaveRequestId == x.Id &&
                        c.Status ==
                            LeaveCancellationStatuses.Pending),
            cancellationToken);

        var approvedRequests = requests.Where(
            x => x.Status == LeaveStatuses.Approved);

        var approvedSnapshots =
            from request in approvedRequests
            join decision in _db.LeaveDecisions.AsNoTracking()
                on request.Id equals decision.LeaveRequestId
            join snapshot in
                _db.LeaveCalculationSnapshots.AsNoTracking()
                on decision.LeaveCalculationSnapshotId
                equals snapshot.Id
            where decision.Decision == LeaveStatuses.Approved
                && snapshot.LeaveRequestId == request.Id
            select new
            {
                RequestId = request.Id,
                request.IsPaidSnapshot,
                RequestStart = request.StartDate,
                RequestEnd = request.EndDate,
                request.RequestedDays,
                snapshot.StartDate,
                snapshot.EndDate,
                snapshot.CalculatedDays,
                snapshot.CalculationDetailsJson
            };

        long paidApprovedDays = 0;
        long unpaidApprovedDays = 0;

        var verifiedRequests = new HashSet<Guid>();

        try
        {
            await foreach (var snapshot in approvedSnapshots
                .AsAsyncEnumerable()
                .WithCancellation(cancellationToken))
            {
                if (!verifiedRequests.Add(snapshot.RequestId) ||
                    snapshot.RequestStart != snapshot.StartDate ||
                    snapshot.RequestEnd != snapshot.EndDate ||
                    snapshot.RequestedDays != snapshot.CalculatedDays)
                {
                    return Fail<ReportResponse>(
                        "IntegrationPending",
                        "Approved leave history is inconsistent.");
                }

                var details =
                    LeaveCalculationDetailsCodec.Deserialize(
                        snapshot.CalculationDetailsJson,
                        snapshot.StartDate,
                        snapshot.EndDate,
                        snapshot.CalculatedDays);

                var days = details.Days.Count(x =>
                    x.IsWorkingDay &&
                    (!filters.FromDate.HasValue ||
                        x.Date >= filters.FromDate.Value) &&
                    (!filters.ToDate.HasValue ||
                        x.Date <= filters.ToDate.Value));

                if (snapshot.IsPaidSnapshot)
                {
                    paidApprovedDays += days;
                }
                else
                {
                    unpaidApprovedDays += days;
                }
            }
        }
        catch (Exception exception)
            when (exception is InvalidOperationException ||
                  exception is ArgumentException)
        {
            return Fail<ReportResponse>(
                "IntegrationPending",
                "Approved leave calculation history is invalid.");
        }

        if (verifiedRequests.Count != approved)
        {
            return Fail<ReportResponse>(
                "IntegrationPending",
                "An approved leave calculation is missing.");
        }

        var ledger = _db.LeaveBalanceLedger
            .AsNoTracking()
            .Where(x =>
                x.LeaveRequestId.HasValue &&
                requests.Any(
                    r => r.Id == x.LeaveRequestId.Value));

        var debitedDays = await ledger
            .Where(x =>
                x.EntryType ==
                    LeaveLedgerEntryTypes.ApprovalDebit)
            .SumAsync(
                x => (long?)x.DaysDelta,
                cancellationToken) ?? 0;

        var restoredDays = await ledger
            .Where(x =>
                x.EntryType ==
                    LeaveLedgerEntryTypes.CancellationCredit)
            .SumAsync(
                x => (long?)x.DaysDelta,
                cancellationToken) ?? 0;

        var metrics = new List<ReportMetricResponse>
        {
            Metric("totalRequests", "Total requests",
                totalCount,
                "Leave requests overlapping the selected date range."),

            Metric("pending", "Pending requests",
                pending, "Requests currently pending."),

            Metric("approved", "Approved requests",
                approved, "Requests currently approved."),

            Metric("rejected", "Rejected requests",
                rejected, "Requests currently rejected."),

            Metric("cancelled", "Cancelled requests",
                cancelled, "Requests currently cancelled."),

            Metric("paidRequests", "Paid leave requests",
                paidRequests,
                "Requests classified as paid by their stored snapshot."),

            Metric("unpaidRequests", "Unpaid leave requests",
                totalCount - paidRequests,
                "Requests classified as unpaid by their stored snapshot."),

            Metric("approvedWorkingDays", "Approved working days",
                paidApprovedDays + unpaidApprovedDays,
                "Working days within the selected dates from approved calculation snapshots."),

            Metric("approvedPaidDays", "Approved paid days",
                paidApprovedDays,
                "Approved paid working days within the selected dates."),

            Metric("approvedUnpaidDays", "Approved unpaid days",
                unpaidApprovedDays,
                "Approved unpaid working days within the selected dates."),

            Metric("pendingCancellations", "Pending cancellations",
                pendingCancellations,
                "Approved requests awaiting a cancellation decision."),

            Metric("approvalDebitedDays", "Approval debited days",
                -debitedDays,
                "Full recorded approval debits for matching requests, not prorated by date."),

            Metric("cancellationRestoredDays", "Restored days",
                restoredDays,
                "Full recorded cancellation credits for matching requests, not prorated by date."),

            Metric("netDebitedDays", "Net debited days",
                -debitedDays - restoredDays,
                "Recorded approval debits less cancellation credits for matching requests.")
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
                    : aggregateRows.Skip(context.Offset)
                        .Take(context.PageSize).ToList(),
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
            from request in requests
            join employee in _db.Employees.AsNoTracking()
                on request.EmployeeId equals employee.Id
            join user in _db.Users.AsNoTracking()
                on employee.UserId equals user.Id
            join department in _db.Departments.AsNoTracking()
                on employee.DepartmentId equals department.Id
            orderby request.StartDate descending,
                request.Id
            select new
            {
                request.Id,
                request.EmployeeId,
                employee.EmployeeNumber,
                user.FullName,
                DepartmentName = department.Name,
                request.LeaveTypeNameSnapshot,
                request.LeaveYear,
                request.StartDate,
                request.EndDate,
                request.RequestedDays,
                request.IsPaidSnapshot,
                request.Status,
                request.RequiresRevalidation,
                RemainingDays = request.LeaveEntitlement == null
                    ? (int?)null
                    : request.LeaveEntitlement.RemainingDays,
                CancellationPending =
                    _db.LeaveCancellationRequests.Any(c =>
                        c.LeaveRequestId == request.Id &&
                        c.Status ==
                            LeaveCancellationStatuses.Pending)
            };

        var records = export
            ? await ordered.Take(MaximumExportRows + 1)
                .ToListAsync(cancellationToken)
            : await ordered.Skip(context.Offset)
                .Take(context.PageSize)
                .ToListAsync(cancellationToken);

        var rows = records.Select(x =>
            (IReadOnlyDictionary<string, object?>)
            new Dictionary<string, object?>
            {
                ["requestId"] = x.Id,
                ["employeeId"] = x.EmployeeId,
                ["employeeNumber"] = x.EmployeeNumber,
                ["fullName"] = x.FullName,
                ["departmentName"] = x.DepartmentName,
                ["leaveType"] = x.LeaveTypeNameSnapshot,
                ["leaveYear"] = x.LeaveYear,
                ["startDate"] = x.StartDate,
                ["endDate"] = x.EndDate,
                ["requestedDays"] = x.RequestedDays,
                ["isPaid"] = x.IsPaidSnapshot,
                ["status"] = x.Status,
                ["requiresRevalidation"] =
                    x.RequiresRevalidation,
                ["remainingDays"] = x.RemainingDays,
                ["cancellationPending"] =
                    x.CancellationPending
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
                Column("requestId", "Request ID", "guid"),
                Column("employeeId", "Employee ID", "guid"),
                Column("employeeNumber", "Employee number"),
                Column("fullName", "Full name"),
                Column("departmentName", "Department"),
                Column("leaveType", "Leave type"),
                Column("leaveYear", "Leave year", "number"),
                Column("startDate", "Start date", "date"),
                Column("endDate", "End date", "date"),
                Column("requestedDays", "Full requested days", "number"),
                Column("isPaid", "Paid leave", "boolean"),
                Column("status", "Status"),
                Column("requiresRevalidation",
                    "Requires revalidation", "boolean"),
                Column("remainingDays",
                    "Current entitlement balance", "number"),
                Column("cancellationPending",
                    "Cancellation pending", "boolean")
            ],
            Rows = rows,
            Page = export ? 1 : context.Page,
            PageSize = export ? rows.Count : context.PageSize,
            TotalCount = totalCount
        });
    }
}
