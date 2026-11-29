namespace NexaHR.Application.DTOs.Attendance;

public sealed record AttendanceSessionResponse(
    Guid Id,
    Guid EmployeeId,
    DateOnly BusinessDate,
    DateTime ClockInAtUtc,
    DateTime? ClockOutAtUtc,
    string Location,
    Guid CalendarPolicyVersionId,
    int CalendarPolicyVersionNumber,
    bool IsWorkingDay,
    bool IsLate,
    bool IsAttendanceOnApprovedLeave,
    bool IsOpen,
    DateTime CreatedAtUtc,
    DateTime? UpdatedAtUtc,
    string RowVersion)
{
    public string Status { get; init; } = string.Empty;

    public bool IsIncomplete { get; init; }

    public double? WorkedDurationMinutes { get; init; }
}

public sealed record AttendancePageResponse(
    int Page,
    int PageSize,
    int TotalCount,
    IReadOnlyList<AttendanceSessionResponse> Items);

public sealed record TeamTodayMemberResponse(
    Guid EmployeeId,
    string EmployeeNumber,
    string FullName,
    Guid DepartmentId,
    string DepartmentName,
    string Status,
    bool IsWorkingDay,
    bool IsOnApprovedLeave,
    bool IsLate,
    bool HasAttendanceException,
    Guid? AttendanceId,
    DateTime? ClockInAtUtc,
    DateTime? ClockOutAtUtc);

public sealed record TeamTodayCountsResponse(
    int TotalEmployees,
    int ClockedIn,
    int ClockedOut,
    int OnApprovedLeave,
    int NotClockedIn,
    int NonWorkingDay,
    int LateCount,
    int AttendanceExceptionCount);

public sealed record TeamTodayResponse(
    DateOnly BusinessDate,
    string BusinessTimeZone,
    Guid CalendarPolicyVersionId,
    int CalendarPolicyVersionNumber,
    TeamTodayCountsResponse Counts,
    int Page,
    int PageSize,
    int TotalCount,
    IReadOnlyList<TeamTodayMemberResponse> Members)
{
    public DateTime RefreshedAtUtc { get; init; }
}
