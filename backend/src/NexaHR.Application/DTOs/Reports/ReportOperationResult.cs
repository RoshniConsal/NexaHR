namespace NexaHR.Application.DTOs.Reports;

public sealed record ReportOperationResult<T>(
    bool Success,
    string Code,
    string Message,
    T? Data = default);
