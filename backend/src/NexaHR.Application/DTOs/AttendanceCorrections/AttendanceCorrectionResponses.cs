namespace NexaHR.Application.DTOs.AttendanceCorrections;

public sealed record AttendanceCorrectionSnapshotResponse(
    Guid Id,
    string SnapshotKind,
    bool RecordExists,
    DateOnly BusinessDate,
    DateTime? ClockInAtUtc,
    DateTime? ClockOutAtUtc,
    string? Location,
    Guid? CalendarPolicyVersionId,
    bool? IsWorkingDay,
    bool? IsLate,
    bool? IsAttendanceOnApprovedLeave,
    string? AttendanceRowVersion,
    DateTime CreatedAtUtc);

public sealed record AttendanceCorrectionDecisionResponse(
    Guid Id,
    string Decision,
    string? Comment,
    string DecidedByRole,
    DateTime DecidedAtUtc,
    Guid OriginalSnapshotId,
    Guid ProposedSnapshotId,
    Guid? AppliedSnapshotId,
    Guid? AppliedAttendanceSessionId);

public sealed record AttendanceCorrectionSummaryResponse(
    Guid Id,
    Guid EmployeeId,
    string EmployeeNumber,
    string EmployeeName,
    Guid? AttendanceId,
    DateOnly BusinessDate,
    string Status,
    string RequesterRole,
    string RequiredApproverRole,
    bool OriginalRecordExists,
    bool RequiresRevalidation,
    DateTime CreatedAtUtc,
    DateTime? UpdatedAtUtc,
    string RowVersion);

public sealed record AttendanceCorrectionDetailResponse(
    AttendanceCorrectionSummaryResponse Request,
    string Reason,
    AttendanceCorrectionSnapshotResponse Original,
    AttendanceCorrectionSnapshotResponse Proposed,
    AttendanceCorrectionSnapshotResponse? Applied,
    AttendanceCorrectionDecisionResponse? Decision);

public sealed record AttendanceCorrectionPageResponse(
    int Page,
    int PageSize,
    int TotalCount,
    IReadOnlyList<AttendanceCorrectionSummaryResponse> Items);
