namespace NexaHR.Application.Interfaces.Leave;

public enum LeaveResultStatus
{
    Success,
    ValidationError,
    Unauthorized,
    Forbidden,
    NotFound,
    Conflict
}

public sealed record LeaveServiceResult<T>(
    LeaveResultStatus Status,
    T? Data,
    string? ErrorCode,
    string? Message)
{
    public bool IsSuccess =>
        Status == LeaveResultStatus.Success;

    public static LeaveServiceResult<T> Ok(T data)
    {
        return new(
            LeaveResultStatus.Success,
            data,
            null,
            null);
    }

    public static LeaveServiceResult<T> Fail(
        LeaveResultStatus status,
        string errorCode,
        string message)
    {
        if (status == LeaveResultStatus.Success)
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
