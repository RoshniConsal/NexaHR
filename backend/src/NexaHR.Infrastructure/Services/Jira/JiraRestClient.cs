using System.Globalization;
using System.Text.Json;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Jira;

public sealed class JiraRestClient : IJiraClient
{
    private readonly JiraClientConfigurationProvider
        _configurationProvider;

    private readonly JiraHttpTransport _transport;

    public JiraRestClient(
        HttpClient httpClient,
        JiraClientConfigurationProvider
            configurationProvider)
    {
        _configurationProvider =
            configurationProvider;

        _transport =
            new JiraHttpTransport(httpClient);
    }

    public async
        Task<JiraClientResult<JiraProjectInfo>>
        GetProjectAsync(
            string projectKey,
            CancellationToken cancellationToken = default)
    {
        if (!_configurationProvider.TryGetConfiguration(
                out var configuration))
        {
            return MissingCredentials<JiraProjectInfo>();
        }

        if (!configuration!.IsProjectAuthorized(projectKey))
        {
            return JiraClientResult<JiraProjectInfo>
                .Failure(JiraErrorCodes.Forbidden);
        }

        return await ExecuteAsync(
            configuration,
            "project",
            projectKey,
            new Dictionary<string, string?>(),
            root =>
            {
                var project =
                    JiraResponseParser.ParseProject(root);

                if (!string.Equals(
                        project.Key,
                        projectKey,
                        StringComparison.Ordinal))
                {
                    throw new JsonException();
                }

                return project;
            },
            JiraErrorCodes.ProjectNotFound,
            cancellationToken);
    }

    public async
        Task<JiraClientResult<JiraAccountPage>>
        SearchAccountsAsync(
            string query,
            int startAt,
            CancellationToken cancellationToken = default)
    {
        if (!_configurationProvider.TryGetConfiguration(
                out var configuration))
        {
            return MissingCredentials<JiraAccountPage>();
        }

        if (string.IsNullOrWhiteSpace(query) ||
            query.Trim().Length < 2 ||
            query.Length > 200 ||
            query.Any(char.IsControl) ||
            startAt < 0 ||
            startAt > 1000)
        {
            return JiraClientResult<JiraAccountPage>
                .Failure(JiraErrorCodes.ValidationFailed);
        }

        return await ExecuteAsync(
            configuration!,
            "user/search",
            null,
            new Dictionary<string, string?>
            {
                ["query"] = query.Trim(),
                ["startAt"] = startAt.ToString(
                    CultureInfo.InvariantCulture),
                ["maxResults"] =
                    JiraIntegrationLimits
                        .AccountSearchPageSize
                        .ToString(
                            CultureInfo.InvariantCulture)
            },
            root => JiraResponseParser.ParseAccounts(
                root, startAt),
            null,
            cancellationToken);
    }

    public async
        Task<JiraClientResult<JiraAccountInfo>>
        GetAccountAsync(
            string accountId,
            CancellationToken cancellationToken = default)
    {
        if (!_configurationProvider.TryGetConfiguration(
                out var configuration))
        {
            return MissingCredentials<JiraAccountInfo>();
        }

        if (!IsValidAccountId(accountId))
        {
            return JiraClientResult<JiraAccountInfo>
                .Failure(JiraErrorCodes.ValidationFailed);
        }

        return await ExecuteAsync(
            configuration!,
            "user",
            null,
            new Dictionary<string, string?>
            {
                ["accountId"] = accountId
            },
            root =>
            {
                var account =
                    JiraResponseParser.ParseAccount(root);

                if (!string.Equals(
                        account.AccountId,
                        accountId,
                        StringComparison.Ordinal))
                {
                    throw new JsonException();
                }

                return account;
            },
            JiraErrorCodes.AccountNotFound,
            cancellationToken);
    }

    public async
        Task<JiraClientResult<JiraIssuePage>>
        SearchIssuesAsync(
            JiraIssueSearchRequest request,
            CancellationToken cancellationToken = default)
    {
        if (!_configurationProvider.TryGetConfiguration(
                out var configuration))
        {
            return MissingCredentials<JiraIssuePage>();
        }

        if (request is null)
        {
            return JiraClientResult<JiraIssuePage>
                .Failure(JiraErrorCodes.ValidationFailed);
        }

        if (!configuration!.IsProjectAuthorized(request.ProjectKey))
        {
            return JiraClientResult<JiraIssuePage>
                .Failure(JiraErrorCodes.Forbidden);
        }

        if (request.AssigneeAccountId is not null &&
            !IsValidAccountId(
                request.AssigneeAccountId))
        {
            return JiraClientResult<JiraIssuePage>
                .Failure(JiraErrorCodes.ValidationFailed);
        }

        if (request.NextPageToken is not null &&
            (string.IsNullOrWhiteSpace(
                request.NextPageToken) ||
             request.NextPageToken.Length > 8192 ||
             request.NextPageToken.Any(char.IsControl)))
        {
            return JiraClientResult<JiraIssuePage>
                .Failure(JiraErrorCodes.ValidationFailed);
        }

        var jql =
            $"project = \"{request.ProjectKey}\"";

        if (request.AssigneeAccountId is not null)
        {
            jql +=
                $" AND assignee = \"{EscapeJql(request.AssigneeAccountId)}\"";
        }

        jql += " ORDER BY key ASC";

        return await ExecuteAsync(
            configuration,
            "search/jql",
            null,
            new Dictionary<string, string?>
            {
                ["jql"] = jql,
                ["maxResults"] =
                    JiraIntegrationLimits.PageSize
                        .ToString(
                            CultureInfo.InvariantCulture),
                ["fields"] =
                    "summary,status,priority,project,assignee,duedate",
                ["nextPageToken"] =
                    request.NextPageToken
            },
            root => JiraResponseParser.ParseIssues(
                root,
                request.ProjectKey,
                request.AssigneeAccountId),
            null,
            cancellationToken);
    }

    private async Task<JiraClientResult<T>>
        ExecuteAsync<T>(
            JiraClientConfiguration configuration,
            string endpoint,
            string? pathSegment,
            IReadOnlyDictionary<string, string?> query,
            Func<JsonElement, T> parser,
            string? notFoundCode,
            CancellationToken cancellationToken)
        where T : class
    {
        var response = await _transport.GetAsync(
            configuration,
            endpoint,
            pathSegment,
            query,
            cancellationToken);

        if (!response.IsSuccess ||
            response.Value is null)
        {
            var errorCode =
                response.UpstreamStatusCode == 404 &&
                notFoundCode is not null
                    ? notFoundCode
                    : response.ErrorCode ??
                        JiraErrorCodes.InvalidResponse;

            return JiraClientResult<T>.Failure(
                errorCode,
                response.UpstreamStatusCode);
        }

        using var document = response.Value;

        try
        {
            return JiraClientResult<T>.Success(
                parser(document.RootElement));
        }
        catch (JsonException)
        {
            return JiraClientResult<T>.Failure(
                JiraErrorCodes.InvalidResponse);
        }
    }

    private static bool IsValidAccountId(
        string? value)
    {
        return !string.IsNullOrWhiteSpace(value)
            && value.Length <= 255
            && value.All(character =>
                char.IsAsciiLetterOrDigit(character)
                || character is ':' or '-' or '_'
                    or '.');
    }

    private static string EscapeJql(string value)
    {
        return value
            .Replace("\\", "\\\\")
            .Replace("\"", "\\\"");
    }

    private static JiraClientResult<T>
        MissingCredentials<T>()
        where T : class
    {
        return JiraClientResult<T>.Failure(
            JiraErrorCodes.CredentialsUnavailable);
    }
}
