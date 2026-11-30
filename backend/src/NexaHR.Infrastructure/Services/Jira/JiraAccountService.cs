using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Jira;

public sealed class JiraAccountService
    : IJiraAccountService
{
    private readonly NexaHRDbContext _db;
    private readonly JiraAuthorization _authorization;
    private readonly JiraClientConfigurationProvider
        _configurationProvider;
    private readonly IJiraClient _jiraClient;

    public JiraAccountService(
        NexaHRDbContext db,
        JiraAuthorization authorization,
        JiraClientConfigurationProvider configurationProvider,
        IJiraClient jiraClient)
    {
        _db = db;
        _authorization = authorization;
        _configurationProvider = configurationProvider;
        _jiraClient = jiraClient;
    }

    public async Task<
        JiraServiceResult<JiraAccountSearchResponse>>
        SearchAccountsAsync(
            Guid actorUserId,
            string? query,
            string? accountId,
            int startAt = 0,
            CancellationToken cancellationToken = default)
    {
        try
        {
            return await SearchCoreAsync(
                actorUserId,
                query,
                accountId,
                startAt,
                cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (System.Data.Common.DbException)
        {
            return Failure(
                503,
                JiraErrorCodes.Unavailable,
                "Jira account lookup is unavailable.");
        }
        catch (InvalidOperationException)
        {
            return Failure(
                500,
                JiraErrorCodes.Unavailable,
                "Unable to complete Jira account lookup.");
        }
    }

    private async Task<
        JiraServiceResult<JiraAccountSearchResponse>>
        SearchCoreAsync(
            Guid actorUserId,
            string? query,
            string? accountId,
            int startAt,
            CancellationToken cancellationToken)
    {
        var authorization =
            await _authorization.AuthorizeManagementAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.Allowed)
        {
            return Failure(
                authorization.StatusCode,
                authorization.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira account lookup access denied.");
        }

        var hasQuery = !string.IsNullOrWhiteSpace(query);
        var hasAccountId =
            !string.IsNullOrWhiteSpace(accountId);

        if (hasQuery == hasAccountId ||
            startAt < 0 ||
            startAt > 1000 ||
            (hasAccountId && startAt != 0))
        {
            return Failure(
                400,
                JiraErrorCodes.ValidationFailed,
                "Provide either a search query or an account ID.");
        }

        query = query?.Trim();
        accountId = accountId?.Trim();

        if (hasQuery &&
            (query is null ||
             query.Length < 2 ||
             query.Length > 200 ||
             query.Any(char.IsControl)))
        {
            return Failure(
                400,
                JiraErrorCodes.ValidationFailed,
                "Invalid Jira account search query.");
        }

        if (hasAccountId &&
            (accountId is null ||
             accountId.Length > 255 ||
             accountId.Any(c =>
                 !char.IsAsciiLetterOrDigit(c) &&
                 c != ':' &&
                 c != '-' &&
                 c != '_' &&
                 c != '.')))
        {
            return Failure(
                400,
                JiraErrorCodes.ValidationFailed,
                "Invalid Jira account ID.");
        }

        var connection = await _db.JiraConnections
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.IsActive,
                cancellationToken);

        if (connection is null)
        {
            return Failure(
                409,
                JiraErrorCodes.ConnectionNotConfigured,
                "Configure Jira before searching accounts.");
        }

        if (!_configurationProvider.TryGetConfiguration(
                out var settings) ||
            settings is null)
        {
            return Failure(
                503,
                JiraErrorCodes.CredentialsUnavailable,
                "Jira server configuration is unavailable.");
        }

        if (!string.Equals(
                connection.CloudId,
                settings.CloudId.ToString("D"),
                StringComparison.OrdinalIgnoreCase) ||
            !string.Equals(
                connection.SiteUrl,
                settings.SiteUri.AbsoluteUri,
                StringComparison.OrdinalIgnoreCase) ||
            !settings.IsProjectAuthorized(
                connection.ProjectKey))
        {
            return Failure(
                409,
                JiraErrorCodes.ConfigurationChanged,
                "Jira connection configuration changed.");
        }

        JiraAccountSearchResponse response;

        if (hasAccountId)
        {
            var result = await _jiraClient.GetAccountAsync(
                accountId!,
                cancellationToken);

            if (!result.IsSuccess ||
                result.Value is null)
            {
                return UpstreamFailure(result.ErrorCode);
            }

            var account = result.Value;

            if (!string.Equals(
                    account.AccountId,
                    accountId,
                    StringComparison.Ordinal))
            {
                return Failure(
                    502,
                    JiraErrorCodes.InvalidResponse,
                    "Jira returned an unexpected account.");
            }

            response = new JiraAccountSearchResponse(
                new[] { ToDto(account) },
                0,
                false);
        }
        else
        {
            var result =
                await _jiraClient.SearchAccountsAsync(
                    query!,
                    startAt,
                    cancellationToken);

            if (!result.IsSuccess ||
                result.Value is null)
            {
                return UpstreamFailure(result.ErrorCode);
            }

            var page = result.Value;

            if (page.StartAt != startAt ||
                page.Accounts.Count >
                    JiraIntegrationLimits.AccountSearchPageSize)
            {
                return Failure(
                    502,
                    JiraErrorCodes.InvalidResponse,
                    "Jira returned an invalid account page.");
            }

            response = new JiraAccountSearchResponse(
                page.Accounts.Select(ToDto).ToArray(),
                page.StartAt,
                page.HasMore &&
                    startAt +
                    JiraIntegrationLimits.AccountSearchPageSize
                    <= 1000);
        }

        // Recheck authorization after the external request.
        _db.ChangeTracker.Clear();

        authorization =
            await _authorization.AuthorizeManagementAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.Allowed)
        {
            return Failure(
                authorization.StatusCode,
                authorization.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira account lookup access denied.");
        }

        var connectionUnchanged =
            await _db.JiraConnections
                .AsNoTracking()
                .AnyAsync(
                    x => x.Id == connection.Id &&
                         x.IsActive &&
                         x.ConfigurationVersion ==
                             connection.ConfigurationVersion,
                    cancellationToken);

        if (!connectionUnchanged ||
            !_configurationProvider.TryGetConfiguration(
                out var currentSettings) ||
            currentSettings is null ||
            currentSettings.CloudId != settings.CloudId ||
            currentSettings.SiteUri != settings.SiteUri ||
            !currentSettings.IsProjectAuthorized(
                connection.ProjectKey) ||
            !string.Equals(
                currentSettings.Email,
                settings.Email,
                StringComparison.Ordinal) ||
            !string.Equals(
                currentSettings.ApiToken,
                settings.ApiToken,
                StringComparison.Ordinal))
        {
            return Failure(
                409,
                JiraErrorCodes.ConfigurationChanged,
                "Jira configuration changed. Refresh and retry.");
        }

        return JiraServiceResult<JiraAccountSearchResponse>
            .Success(response);
    }

    private static JiraAccountDto ToDto(
        JiraAccountInfo account)
    {
        return new JiraAccountDto(
            account.AccountId,
            account.DisplayName,
            account.IsActive,
            account.AccountType);
    }

    private static
        JiraServiceResult<JiraAccountSearchResponse>
        UpstreamFailure(string? errorCode)
    {
        var code =
            errorCode ?? JiraErrorCodes.Unavailable;

        var status = code switch
        {
            JiraErrorCodes.ValidationFailed => 400,
            JiraErrorCodes.AccountNotFound => 404,
            JiraErrorCodes.Forbidden => 403,
            JiraErrorCodes.RateLimited => 429,
            JiraErrorCodes.Timeout => 504,
            JiraErrorCodes.InvalidResponse => 502,
            _ => 503
        };

        return Failure(
            status,
            code,
            "Unable to retrieve Jira accounts.");
    }

    private static
        JiraServiceResult<JiraAccountSearchResponse>
        Failure(
            int statusCode,
            string errorCode,
            string message)
    {
        return JiraServiceResult<JiraAccountSearchResponse>
            .Failure(
                statusCode,
                errorCode,
                message);
    }
}
