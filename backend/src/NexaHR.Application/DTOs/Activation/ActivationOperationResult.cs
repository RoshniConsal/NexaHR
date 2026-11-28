namespace NexaHR.Application.DTOs.Activation;

public enum ActivationOperationStatus
{
    Success,
    ValidationError,
    Forbidden,
    NotFound,
    Conflict,
    Unavailable,
    InternalError
}

public sealed class ActivationOperationResult<T>
{
    public ActivationOperationStatus Status { get; init; }

    public T? Data { get; init; }

    public string? ErrorCode { get; init; }

    public string? Message { get; init; }
}
