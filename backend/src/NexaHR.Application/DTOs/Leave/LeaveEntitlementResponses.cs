namespace NexaHR.Application.DTOs.Leave;

public sealed record LeaveEntitlementResponse(
    Guid Id,
    Guid EmployeeId,
    Guid LeaveTypeId,
    string LeaveTypeName,
    bool IsLeaveTypeActive,
    int LeaveYear,
    int OpeningAllowanceDays,
    int RemainingDays,
    DateTime CreatedAtUtc,
    DateTime? UpdatedAtUtc,
    string RowVersion);

public sealed record LeaveLedgerEntryResponse(
    Guid Id,
    Guid LeaveEntitlementId,
    Guid EmployeeId,
    Guid LeaveTypeId,
    int LeaveYear,
    string EntryType,
    int DaysDelta,
    int BalanceBeforeDays,
    int BalanceAfterDays,
    string? Reason,
    Guid? LeaveRequestId,
    Guid? LeaveDecisionId,
    Guid? LeaveCancellationDecisionId,
    Guid? CreatedByUserId,
    DateTime CreatedAtUtc);

public sealed record LeaveEntitlementChangeResponse(
    LeaveEntitlementResponse Entitlement,
    LeaveLedgerEntryResponse LedgerEntry);

public sealed record LeaveBalanceItemResponse(
    Guid LeaveTypeId,
    string LeaveTypeName,
    bool IsPaid,
    bool IsActive,
    bool HasEntitlement,
    int? OpeningAllowanceDays,
    int? RemainingDays,
    string? RowVersion);

public sealed record EmployeeLeaveBalancesResponse(
    Guid EmployeeId,
    int LeaveYear,
    IReadOnlyList<LeaveBalanceItemResponse> Balances);

public sealed record LeaveLedgerPageResponse(
    Guid EmployeeId,
    int LeaveYear,
    Guid? LeaveTypeId,
    int Page,
    int PageSize,
    int TotalCount,
    IReadOnlyList<LeaveLedgerEntryResponse> Entries);
