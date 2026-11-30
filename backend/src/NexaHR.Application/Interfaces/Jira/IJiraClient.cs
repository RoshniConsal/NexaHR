namespace NexaHR.Application.Interfaces.Jira;

/// <summary>
/// Read-only access to the server-authorized Jira Cloud
/// connection. Credentials remain in infrastructure.
/// </summary>
public interface IJiraClient
{
    Task<JiraClientResult<JiraProjectInfo>>
        GetProjectAsync(
            string projectKey,
            CancellationToken cancellationToken = default);

    Task<JiraClientResult<JiraAccountPage>>
        SearchAccountsAsync(
            string query,
            int startAt,
            CancellationToken cancellationToken = default);

    Task<JiraClientResult<JiraAccountInfo>>
        GetAccountAsync(
            string accountId,
            CancellationToken cancellationToken = default);

    Task<JiraClientResult<JiraIssuePage>>
        SearchIssuesAsync(
            JiraIssueSearchRequest request,
            CancellationToken cancellationToken = default);
}
