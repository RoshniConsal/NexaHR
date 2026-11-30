namespace NexaHR.Application.Interfaces.Jira;

public sealed record JiraServiceResult<T>
    where T : class
{
    public bool IsSuccess { get; private init; }

    public int StatusCode { get; private init; }

    public T? Data { get; private init; }

    public string? ErrorCode { get; private init; }

    public string? Message { get; private init; }

    public static JiraServiceResult<T> Success(
        T data,
        int statusCode = 200)
    {
        ArgumentNullException.ThrowIfNull(data);

        if (statusCode is not (200 or 201 or 202))
        {
            throw new ArgumentOutOfRangeException(
                nameof(statusCode));
        }

        return new JiraServiceResult<T>
        {
            IsSuccess = true,
            StatusCode = statusCode,
            Data = data
        };
    }

    public static JiraServiceResult<T> Failure(
        int statusCode,
        string errorCode,
        string message)
    {
        if (statusCode is not
            (400 or 401 or 403 or 404 or 409 or
             429 or 500 or 502 or 503 or 504))
        {
            throw new ArgumentOutOfRangeException(
                nameof(statusCode));
        }

        ArgumentException.ThrowIfNullOrWhiteSpace(
            errorCode);

        ArgumentException.ThrowIfNullOrWhiteSpace(
            message);

        return new JiraServiceResult<T>
        {
            IsSuccess = false,
            StatusCode = statusCode,
            ErrorCode = errorCode,
            Message = message
        };
    }
}
