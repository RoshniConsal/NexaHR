using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Leave;

namespace NexaHR.Infrastructure.Services.Attendance;

internal sealed class AttendanceTransactionExecutor
{
    private readonly LeaveTransactionExecutor _executor;

    internal AttendanceTransactionExecutor(
        NexaHRDbContext db)
    {
        _executor = new LeaveTransactionExecutor(db);
    }

    internal async Task<AttendanceServiceResult<T>>
        ExecuteAsync<T>(
            Func<CancellationToken,
                Task<AttendanceServiceResult<T>>> operation,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(operation);

        var result = await _executor.ExecuteAsync<T>(
            async ct =>
            {
                var attendanceResult =
                    await operation(ct);

                if (attendanceResult.IsSuccess)
                {
                    return LeaveServiceResult<T>.Ok(
                        attendanceResult.Data!);
                }

                var status = attendanceResult.Status switch
                {
                    AttendanceResultStatus.ValidationError =>
                        LeaveResultStatus.ValidationError,

                    AttendanceResultStatus.Unauthorized =>
                        LeaveResultStatus.Unauthorized,

                    AttendanceResultStatus.Forbidden =>
                        LeaveResultStatus.Forbidden,

                    AttendanceResultStatus.NotFound =>
                        LeaveResultStatus.NotFound,

                    AttendanceResultStatus.Conflict =>
                        LeaveResultStatus.Conflict,

                    _ => throw new InvalidOperationException(
                        "Unsupported attendance result status.")
                };

                return LeaveServiceResult<T>.Fail(
                    status,
                    attendanceResult.ErrorCode
                        ?? "ATTENDANCE_OPERATION_FAILED",
                    attendanceResult.Message
                        ?? "Attendance operation failed.");
            },
            cancellationToken);

        if (result.IsSuccess)
        {
            return AttendanceServiceResult<T>.Ok(
                result.Data!);
        }

        var attendanceStatus = result.Status switch
        {
            LeaveResultStatus.ValidationError =>
                AttendanceResultStatus.ValidationError,

            LeaveResultStatus.Unauthorized =>
                AttendanceResultStatus.Unauthorized,

            LeaveResultStatus.Forbidden =>
                AttendanceResultStatus.Forbidden,

            LeaveResultStatus.NotFound =>
                AttendanceResultStatus.NotFound,

            LeaveResultStatus.Conflict =>
                AttendanceResultStatus.Conflict,

            _ => throw new InvalidOperationException(
                "Unsupported transaction result status.")
        };

        if (result.ErrorCode == "LEAVE_WRITE_CONFLICT")
        {
            return AttendanceServiceResult<T>.Fail(
                AttendanceResultStatus.Conflict,
                "ATTENDANCE_WRITE_CONFLICT",
                "Attendance data changed concurrently. " +
                "Refresh the current record and try again.");
        }

        return AttendanceServiceResult<T>.Fail(
            attendanceStatus,
            result.ErrorCode
                ?? "ATTENDANCE_OPERATION_FAILED",
            result.Message
                ?? "Attendance operation failed.");
    }
}
