using NexaHR.Application.DTOs.Reports;

namespace NexaHR.Application.Interfaces.Reports;

public interface IReportService
{
    // API-150: Role-authorized filtered report.
    Task<ReportOperationResult<ReportResponse>>
        GetReportAsync(
            Guid actorUserId,
            string reportType,
            ReportQuery query,
            CancellationToken cancellationToken = default);

    // API-151: CSV of the same authorized filtered dataset.
    // Pagination must not silently truncate the export.
    Task<ReportOperationResult<ReportExportResponse>>
        ExportReportAsync(
            Guid actorUserId,
            string reportType,
            ReportQuery query,
            CancellationToken cancellationToken = default);
}
