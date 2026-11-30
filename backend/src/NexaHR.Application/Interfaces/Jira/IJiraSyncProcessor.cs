namespace NexaHR.Application.Interfaces.Jira;

/// <summary>
/// Internal background processing contract.
/// Not exposed as an HTTP endpoint.
/// </summary>
public interface IJiraSyncProcessor
{
    Task<bool> ProcessNextAsync(
        CancellationToken cancellationToken = default);
}
