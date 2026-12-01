using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Jira;

internal sealed record JiraSyncFetchResult(
    bool IsSuccess,
    IReadOnlyList<JiraIssueInfo> Issues,
    int PagesFetched,
    int IssuesFetched,
    string? ErrorCode);

internal sealed class JiraSyncPageFetcher
{
    private readonly IJiraClient _jiraClient;

    public JiraSyncPageFetcher(
        IJiraClient jiraClient)
    {
        _jiraClient = jiraClient;
    }

    internal async Task<JiraSyncFetchResult>
        FetchAsync(
            string projectId,
            string projectKey,
            string? assigneeAccountId,
            CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        if (string.IsNullOrWhiteSpace(projectId) ||
            string.IsNullOrWhiteSpace(projectKey) ||
            (assigneeAccountId is not null &&
             string.IsNullOrWhiteSpace(assigneeAccountId)))
        {
            return Failure(
                JiraErrorCodes.ValidationFailed,
                0,
                0);
        }

        using var timeout =
            CancellationTokenSource
                .CreateLinkedTokenSource(
                    cancellationToken);

        timeout.CancelAfter(
            TimeSpan.FromSeconds(
                JiraIntegrationLimits
                    .MaximumSyncDurationSeconds));

        var token = timeout.Token;

        var issues =
            new Dictionary<string, JiraIssueInfo>(
                StringComparer.Ordinal);

        var issueKeys =
            new Dictionary<string, string>(
                StringComparer.OrdinalIgnoreCase);

        var seenTokens =
            new HashSet<string>(
                StringComparer.Ordinal);

        string? nextPageToken = null;

        var pagesFetched = 0;
        var issuesFetched = 0;

        try
        {
            for (
                var pageNumber = 1;
                pageNumber <=
                    JiraIntegrationLimits.MaximumPages;
                pageNumber++)
            {
                token.ThrowIfCancellationRequested();

                var result =
                    await _jiraClient.SearchIssuesAsync(
                        new JiraIssueSearchRequest(
                            projectKey,
                            assigneeAccountId,
                            nextPageToken),
                        token);

                token.ThrowIfCancellationRequested();

                if (!result.IsSuccess)
                {
                    return Failure(
                        NormalizeError(result.ErrorCode),
                        pagesFetched,
                        issuesFetched);
                }

                var page = result.Value;

                if (page is null ||
                    page.Issues is null ||
                    page.Issues.Count >
                        JiraIntegrationLimits.PageSize)
                {
                    return Failure(
                        JiraErrorCodes.InvalidResponse,
                        pagesFetched,
                        issuesFetched);
                }

                pagesFetched++;

                if (issuesFetched + page.Issues.Count >
                    JiraIntegrationLimits.MaximumIssues)
                {
                    return Failure(
                        JiraErrorCodes.PaginationLimitExceeded,
                        pagesFetched,
                        issuesFetched);
                }

                issuesFetched += page.Issues.Count;

                foreach (var issue in page.Issues)
                {
                    token.ThrowIfCancellationRequested();

                    if (!IsValidIssue(
                            issue,
                            projectId,
                            projectKey,
                            assigneeAccountId))
                    {
                        return Failure(
                            JiraErrorCodes.InvalidResponse,
                            pagesFetched,
                            issuesFetched);
                    }

                    if (issues.TryGetValue(
                            issue.Id,
                            out var existing))
                    {
                        if (existing != issue)
                        {
                            return Failure(
                                JiraErrorCodes.InvalidResponse,
                                pagesFetched,
                                issuesFetched);
                        }

                        // Exact duplicate: retain one copy.
                        continue;
                    }

                    if (issueKeys.TryGetValue(
                            issue.Key,
                            out var existingId) &&
                        !string.Equals(
                            existingId,
                            issue.Id,
                            StringComparison.Ordinal))
                    {
                        return Failure(
                            JiraErrorCodes.InvalidResponse,
                            pagesFetched,
                            issuesFetched);
                    }

                    issues.Add(issue.Id, issue);
                    issueKeys.Add(issue.Key, issue.Id);
                }

                if (page.IsLast)
                {
                    if (!string.IsNullOrEmpty(
                            page.NextPageToken))
                    {
                        return Failure(
                            JiraErrorCodes.InvalidResponse,
                            pagesFetched,
                            issuesFetched);
                    }

                    token.ThrowIfCancellationRequested();

                    return new JiraSyncFetchResult(
                        true,
                        issues.Values
                            .OrderBy(
                                x => x.Key,
                                StringComparer.Ordinal)
                            .ToArray(),
                        pagesFetched,
                        issuesFetched,
                        null);
                }

                if (string.IsNullOrWhiteSpace(
                        page.NextPageToken) ||
                    page.NextPageToken.Length > 8192 ||
                    !seenTokens.Add(page.NextPageToken))
                {
                    return Failure(
                        JiraErrorCodes.InvalidResponse,
                        pagesFetched,
                        issuesFetched);
                }

                if (pageNumber ==
                    JiraIntegrationLimits.MaximumPages)
                {
                    return Failure(
                        JiraErrorCodes.PaginationLimitExceeded,
                        pagesFetched,
                        issuesFetched);
                }

                nextPageToken = page.NextPageToken;
            }

            return Failure(
                JiraErrorCodes.PaginationLimitExceeded,
                pagesFetched,
                issuesFetched);
        }
        catch (OperationCanceledException)
            when (!cancellationToken.IsCancellationRequested)
        {
            return Failure(
                JiraErrorCodes.Timeout,
                pagesFetched,
                issuesFetched);
        }
        catch (HttpRequestException)
        {
            return Failure(
                JiraErrorCodes.Unavailable,
                pagesFetched,
                issuesFetched);
        }
    }

    private static bool IsValidIssue(
        JiraIssueInfo? issue,
        string projectId,
        string projectKey,
        string? assigneeAccountId)
    {
        if (issue is null ||
            !IsRequiredText(issue.Id, 100) ||
            !IsRequiredText(issue.Key, 100) ||
            !IsRequiredText(issue.Summary, 1000) ||
            !IsRequiredText(issue.Status, 200) ||
            !IsRequiredText(issue.ProjectId, 100) ||
            !IsRequiredText(issue.ProjectKey, 100) ||
            issue.Priority?.Length > 100 ||
            issue.AssigneeAccountId?.Length > 255)
        {
            return false;
        }

        if (!string.Equals(
                issue.ProjectId,
                projectId,
                StringComparison.Ordinal) ||
            !string.Equals(
                issue.ProjectKey,
                projectKey,
                StringComparison.Ordinal))
        {
            return false;
        }

        if (assigneeAccountId is not null &&
            !string.Equals(
                issue.AssigneeAccountId,
                assigneeAccountId,
                StringComparison.Ordinal))
        {
            return false;
        }

        return true;
    }

    private static bool IsRequiredText(
        string? value,
        int maximumLength)
    {
        return !string.IsNullOrWhiteSpace(value) &&
               value.Length <= maximumLength;
    }

    private static string NormalizeError(
        string? errorCode)
    {
        return errorCode switch
        {
            JiraErrorCodes.CredentialsUnavailable =>
                JiraErrorCodes.CredentialsUnavailable,

            JiraErrorCodes.AuthenticationFailed =>
                JiraErrorCodes.AuthenticationFailed,

            JiraErrorCodes.Forbidden =>
                JiraErrorCodes.Forbidden,

            JiraErrorCodes.ProjectNotFound =>
                JiraErrorCodes.ProjectNotFound,

            JiraErrorCodes.AccountNotFound =>
                JiraErrorCodes.AccountNotFound,

            JiraErrorCodes.RateLimited =>
                JiraErrorCodes.RateLimited,

            JiraErrorCodes.Timeout =>
                JiraErrorCodes.Timeout,

            JiraErrorCodes.InvalidResponse =>
                JiraErrorCodes.InvalidResponse,

            JiraErrorCodes.PaginationLimitExceeded =>
                JiraErrorCodes.PaginationLimitExceeded,

            JiraErrorCodes.ValidationFailed =>
                JiraErrorCodes.ValidationFailed,

            JiraErrorCodes.ConfigurationChanged =>
                JiraErrorCodes.ConfigurationChanged,

            _ => JiraErrorCodes.Unavailable
        };
    }

    private static JiraSyncFetchResult Failure(
        string errorCode,
        int pagesFetched,
        int issuesFetched)
    {
        // Failed fetches never return partially collected
        // issues to the cache publication component.
        return new JiraSyncFetchResult(
            false,
            Array.Empty<JiraIssueInfo>(),
            pagesFetched,
            issuesFetched,
            errorCode);
    }
}
