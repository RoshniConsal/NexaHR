namespace NexaHR.Application.Interfaces.Jira;

public sealed record JiraClientResult<T>
    where T : class
{
    public bool IsSuccess { get; private init; }

    public T? Value { get; private init; }

    public string? ErrorCode { get; private init; }

    public int? UpstreamStatusCode { get; private init; }

    public static JiraClientResult<T> Success(T value)
    {
        ArgumentNullException.ThrowIfNull(value);

        return new JiraClientResult<T>
        {
            IsSuccess = true,
            Value = value
        };
    }

    public static JiraClientResult<T> Failure(
        string errorCode,
        int? upstreamStatusCode = null)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(
            errorCode);

        return new JiraClientResult<T>
        {
            IsSuccess = false,
            ErrorCode = errorCode,
            UpstreamStatusCode = upstreamStatusCode
        };
    }
}
