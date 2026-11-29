using NexaHR.Application.DTOs.Attendance;

namespace NexaHR.Application.Interfaces.Attendance;

public interface IAttendanceService
{
    // API-117
    Task<AttendanceServiceResult<AttendanceSessionResponse>>
        ClockInAsync(
            Guid actorUserId,
            ClockInRequest request,
            CancellationToken cancellationToken = default);

    // API-118
    Task<AttendanceServiceResult<AttendanceSessionResponse>>
        ClockOutAsync(
            Guid actorUserId,
            ClockOutRequest request,
            CancellationToken cancellationToken = default);

    // API-119
    Task<AttendanceServiceResult<AttendancePageResponse>>
        GetAttendanceAsync(
            Guid actorUserId,
            AttendanceQuery query,
            CancellationToken cancellationToken = default);

    // API-120
    Task<AttendanceServiceResult<AttendanceSessionResponse>>
        GetAttendanceByIdAsync(
            Guid actorUserId,
            Guid attendanceId,
            CancellationToken cancellationToken = default);

    // API-121
    Task<AttendanceServiceResult<TeamTodayResponse>>
        GetTeamTodayAsync(
            Guid actorUserId,
            TeamTodayQuery query,
            CancellationToken cancellationToken = default);
}
