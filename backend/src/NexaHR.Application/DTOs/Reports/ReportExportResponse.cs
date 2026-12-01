namespace NexaHR.Application.DTOs.Reports;

public sealed class ReportExportResponse
{
    public byte[] Content { get; init; } = [];

    public string ContentType { get; init; } =
        "text/csv; charset=utf-8";

    public string FileName { get; init; } =
        string.Empty;

    public string ReportType { get; init; } =
        string.Empty;

    public string Projection { get; init; } =
        string.Empty;

    public DateTime AsOfUtc { get; init; }

    public string TimeZone { get; init; } =
        "Asia/Colombo";

    public ReportFilterResponse Filters { get; init; } =
        new();

    public int ExportedRowCount { get; init; }
}
