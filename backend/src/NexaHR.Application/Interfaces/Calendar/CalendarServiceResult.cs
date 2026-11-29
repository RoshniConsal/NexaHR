namespace NexaHR.Application.Interfaces.Calendar;

public enum CalendarResultStatus
{
    Success,
    ValidationError,
    Unauthorized,
    Forbidden,
    NotFound,
    Conflict
}

public sealed record CalendarServiceResult<T>(
    CalendarResultStatus Status,
    T? Data,
    string? ErrorCode,
    string? Message)
{
    public bool IsSuccess =>
        Status == CalendarResultStatus.Success;

    public static CalendarServiceResult<T> Ok(T data) =>
        new(
            CalendarResultStatus.Success,
            data,
            null,
            null);

    public static CalendarServiceResult<T> Fail(
        CalendarResultStatus status,
        string errorCode,
        string message)
    {
        if (status == CalendarResultStatus.Success)
        {
            throw new ArgumentException(
                "Failure status cannot be Success.",
                nameof(status));
        }

        return new(
            status,
            default,
            errorCode,
            message);
    }
}
