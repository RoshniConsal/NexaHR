namespace NexaHR.Application.DTOs.Reports;

public sealed class ReportResponse
{
    public string ReportType { get; init; } =
        string.Empty;

    public string Projection { get; init; } =
        string.Empty;

    public DateTime AsOfUtc { get; init; }

    public string TimeZone { get; init; } =
        "Asia/Colombo";

    public ReportFilterResponse Filters { get; init; } =
        new();

    public IReadOnlyList<ReportMetricResponse> Metrics
        { get; init; } = [];

    public IReadOnlyList<ReportColumnResponse> Columns
        { get; init; } = [];

    public IReadOnlyList<IReadOnlyDictionary<string, object?>> Rows
        { get; init; } = [];

    public int Page { get; init; }

    public int PageSize { get; init; }

    public int TotalCount { get; init; }
}

public sealed class ReportFilterResponse
{
    public DateOnly? FromDate { get; init; }

    public DateOnly? ToDate { get; init; }

    public Guid? DepartmentId { get; init; }

    public Guid? VacancyId { get; init; }

    public string? Stage { get; init; }

    public string? Status { get; init; }
}

public sealed class ReportMetricResponse
{
    public string Key { get; init; } =
        string.Empty;

    public string Label { get; init; } =
        string.Empty;

    public decimal? Value { get; init; }

    public string Status { get; init; } =
        "available";

    public string Definition { get; init; } =
        string.Empty;
}

public sealed class ReportColumnResponse
{
    public string Key { get; init; } =
        string.Empty;

    public string Label { get; init; } =
        string.Empty;

    public string DataType { get; init; } =
        "string";
}
