using System.Data;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Reports;

namespace NexaHR.Infrastructure.Services.Reports;

public sealed partial class ReportService
{
    // API-150 entry point.
    public Task<ReportOperationResult<ReportResponse>>
        GetReportAsync(
            Guid actorUserId,
            string reportType,
            ReportQuery query,
            CancellationToken cancellationToken = default)
    {
        return ExecuteReportAsync(
            actorUserId,
            reportType,
            query,
            export: false,
            cancellationToken);
    }

    // Shared execution path for JSON and CSV.
    // Both outputs must use the same authorization,
    // filter validation and report projections.
    private async Task<ReportOperationResult<ReportResponse>>
        ExecuteReportAsync(
            Guid actorUserId,
            string reportType,
            ReportQuery query,
            bool export,
            CancellationToken cancellationToken)
    {
        var strategy =
            _db.Database.CreateExecutionStrategy();

        return await strategy.ExecuteAsync(async () =>
        {
            cancellationToken.ThrowIfCancellationRequested();

            await using var transaction =
                await _db.Database.BeginTransactionAsync(
                    IsolationLevel.Serializable,
                    cancellationToken);

            var prepared = await PrepareContextAsync(
                actorUserId,
                reportType,
                query,
                cancellationToken);

            if (!prepared.Success ||
                prepared.Data is null)
            {
                await transaction.RollbackAsync(
                    CancellationToken.None);

                return Fail<ReportResponse>(
                    prepared.Code,
                    prepared.Message);
            }

            var context = prepared.Data;

            // Workforce is currently an active snapshot.
            // Never accept filters that the query ignores.
            if (context.ReportType == WorkforceReport)
            {
                if (context.Filters.FromDate.HasValue ||
                    context.Filters.ToDate.HasValue)
                {
                    await transaction.RollbackAsync(
                        CancellationToken.None);

                    return Fail<ReportResponse>(
                        "ValidationError",
                        "Date filters are not supported for the current workforce snapshot.");
                }

                if (context.Filters.Status is not null &&
                    context.Filters.Status != "Active")
                {
                    await transaction.RollbackAsync(
                        CancellationToken.None);

                    return Fail<ReportResponse>(
                        "ValidationError",
                        "Only the Active status is supported for the current workforce snapshot.");
                }
            }

            var result = context.ReportType switch
            {
                HiringReport =>
                    await BuildHiringReportAsync(
                        context,
                        export,
                        cancellationToken),

                WorkforceReport =>
                    await BuildWorkforceReportAsync(
                        context,
                        export,
                        cancellationToken),

                AttendanceReport =>
                    await BuildAttendanceReportAsync(
                        context,
                        export,
                        cancellationToken),

                LeaveReport =>
                    await BuildLeaveReportAsync(
                        context,
                        export,
                        cancellationToken),

                _ =>
                    Fail<ReportResponse>(
                        "ValidationError",
                        "Unsupported report type.")
            };

            if (!result.Success ||
                result.Data is null)
            {
                await transaction.RollbackAsync(
                    CancellationToken.None);

                return result;
            }

            // Defense in depth: CEO responses must never
            // contain individual employee or candidate rows.
            if (context.Projection == AggregateProjection &&
                !IsAggregateProjectionSafe(result.Data))
            {
                await transaction.RollbackAsync(
                    CancellationToken.None);

                return Fail<ReportResponse>(
                    "InternalError",
                    "Report projection validation failed.");
            }

            // Ensure all row keys match declared columns.
            if (!HasValidReportColumns(result.Data))
            {
                await transaction.RollbackAsync(
                    CancellationToken.None);

                return Fail<ReportResponse>(
                    "InternalError",
                    "Report column validation failed.");
            }

            await transaction.CommitAsync(
                cancellationToken);

            return result;
        });
    }

    private static bool IsAggregateProjectionSafe(
        ReportResponse report)
    {
        if (report.Projection != AggregateProjection)
        {
            return false;
        }

        var allowed = new HashSet<string>(
            StringComparer.Ordinal)
        {
            "metric",
            "label",
            "value",
            "definition"
        };

        if (report.Columns.Count != allowed.Count ||
            !allowed.SetEquals(
                report.Columns.Select(x => x.Key)))
        {
            return false;
        }

        return report.Rows.All(row =>
            row.Count == allowed.Count &&
            allowed.SetEquals(row.Keys));
    }

    private static bool HasValidReportColumns(
        ReportResponse report)
    {
        var columns = report.Columns
            .Select(x => x.Key)
            .ToHashSet(StringComparer.Ordinal);

        if (columns.Count == 0 ||
            columns.Count != report.Columns.Count ||
            columns.Any(string.IsNullOrWhiteSpace))
        {
            return false;
        }

        return report.Rows.All(row =>
            row.Count == columns.Count &&
            columns.SetEquals(row.Keys));
    }
}
