namespace NexaHR.Application.DTOs.Leave;

public sealed record LeaveTypeResponse(
    Guid Id,
    string Name,
    string? Description,
    bool IsPaid,
    bool IsActive,
    Guid PolicyVersionId,
    int PolicyVersionNumber,
    DateTime PolicyCreatedAtUtc,
    string RowVersion);

public sealed record LeaveTypeAffectedRequestResponse(
    Guid RequestId,
    Guid EmployeeId,
    DateOnly StartDate,
    DateOnly EndDate,
    int RequestedDays,
    string ImpactReason,
    bool RequiresRevalidation);

public sealed record LeaveTypeChangeResponse(
    LeaveTypeResponse LeaveType,
    int AffectedPendingRequestCount,
    IReadOnlyList<LeaveTypeAffectedRequestResponse>
        AffectedPendingRequests,
    IReadOnlyList<string> Warnings);
