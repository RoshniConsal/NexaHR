namespace NexaHR.Application.DTOs.LeaveManagement;

public sealed record LeaveCalculationDayResponse(
    DateOnly Date,
    Guid CalendarPolicyVersionId,
    bool IsWorkingDay);

public sealed record LeaveEligibilityIssueResponse(
    string Code,
    string Message);

public sealed record LeavePreviewResponse(
    Guid EmployeeId,
    Guid LeaveTypeId,
    string LeaveTypeName,
    Guid LeaveTypePolicyVersionId,
    int LeaveTypePolicyVersionNumber,
    bool IsPaid,
    int LeaveYear,
    DateOnly StartDate,
    DateOnly EndDate,
    int CalendarDays,
    int WorkingDays,
    int NonWorkingDays,
    Guid? LeaveEntitlementId,
    int? AvailableBalanceDays,
    int? ProjectedBalanceDays,
    bool IsEligible,
    IReadOnlyList<LeaveEligibilityIssueResponse> Issues,
    IReadOnlyList<LeaveCalculationDayResponse> Days,
    DateTime CalculatedAtUtc);

public sealed record LeaveCalculationSnapshotResponse(
    Guid Id,
    int RevisionNumber,
    DateOnly StartDate,
    DateOnly EndDate,
    int CalculatedDays,
    Guid LeaveTypePolicyVersionId,
    Guid CalendarPolicyVersionId,
    IReadOnlyList<LeaveCalculationDayResponse> Days,
    DateTime CreatedAtUtc);

public sealed record LeaveDecisionResponse(
    Guid Id,
    string Decision,
    string? Comment,
    string DecidedByRole,
    DateTime DecidedAtUtc,
    Guid LeaveCalculationSnapshotId,
    int? PreviousBalanceDays,
    int? ResultingBalanceDays);

public sealed record LeaveCancellationSummaryResponse(
    Guid Id,
    Guid LeaveRequestId,
    string Status,
    string RequesterRole,
    string RequiredApproverRole,
    DateTime CreatedAtUtc,
    DateTime? UpdatedAtUtc,
    string RowVersion);

public sealed record LeaveRequestSummaryResponse(
    Guid Id,
    Guid EmployeeId,
    string EmployeeNumber,
    string EmployeeName,
    Guid LeaveTypeId,
    string LeaveTypeName,
    bool IsPaid,
    int LeaveYear,
    DateOnly StartDate,
    DateOnly EndDate,
    int RequestedDays,
    string Status,
    string RequesterRole,
    string RequiredApproverRole,
    bool RequiresRevalidation,
    DateTime CreatedAtUtc,
    DateTime? UpdatedAtUtc,
    DateTime? CancelledAtUtc,
    string RowVersion,
    LeaveCancellationSummaryResponse? LatestCancellation);

public sealed record LeaveRequestDetailResponse(
    LeaveRequestSummaryResponse Request,
    string? Reason,
    IReadOnlyList<LeaveCalculationSnapshotResponse>
        CalculationSnapshots,
    LeaveDecisionResponse? Decision,
    IReadOnlyList<LeaveCancellationSummaryResponse>
        CancellationHistory);

public sealed record LeaveRequestPageResponse(
    int Page,
    int PageSize,
    int TotalCount,
    IReadOnlyList<LeaveRequestSummaryResponse> Items);

public sealed record LeaveApprovalImpactResponse(
    Guid LeaveRequestId,
    string RowVersion,
    int SubmittedDays,
    int RecalculatedDays,
    bool RequiresRevalidation,
    bool CalculationChanged,
    bool CanApprove,
    LeavePreviewResponse CurrentCalculation);

public sealed record LeaveCancellationDecisionResponse(
    Guid Id,
    string Decision,
    string? Comment,
    string DecidedByRole,
    DateTime DecidedAtUtc,
    int RestoredDays,
    int? PreviousBalanceDays,
    int? ResultingBalanceDays);

public sealed record LeaveCancellationImpactResponse(
    int LeaveYear,
    int OriginallyApprovedDays,
    int RestorableDays,
    int? CurrentBalanceDays,
    int? ProjectedBalanceDays,
    bool CanApprove,
    IReadOnlyList<LeaveEligibilityIssueResponse> Issues,
    DateTime CalculatedAtUtc);

public sealed record LeaveCancellationDetailResponse(
    LeaveCancellationSummaryResponse Cancellation,
    LeaveRequestSummaryResponse LeaveRequest,
    string Reason,
    LeaveCancellationDecisionResponse? Decision,
    LeaveCancellationImpactResponse? RestorationPreview);
