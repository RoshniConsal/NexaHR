namespace NexaHR.Application.Interfaces.Attendance;

public enum AttendanceResultStatus
{
    Success,
    ValidationError,
    Unauthorized,
    Forbidden,
    NotFound,
    Conflict
}

public sealed record AttendanceServiceResult<T>(
    AttendanceResultStatus Status,
    T? Data,
    string? ErrorCode,
    string? Message)
{
    public bool IsSuccess =>
        Status == AttendanceResultStatus.Success;

    public static AttendanceServiceResult<T> Ok(T data)
    {
        return new(
            AttendanceResultStatus.Success,
            data,
            null,
            null);
    }

    public static AttendanceServiceResult<T> Fail(
        AttendanceResultStatus status,
        string errorCode,
        string message)
    {
        if (status == AttendanceResultStatus.Success)
        {
            throw new ArgumentException(
                "A failure result cannot use Success status.",
                nameof(status));
        }

        return new(
            status,
            default,
            errorCode,
            message);
    }
}
