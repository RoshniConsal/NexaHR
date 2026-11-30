using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Jira;

public sealed partial class JiraConnectionService
    : IJiraConnectionService
{
    private readonly NexaHRDbContext _db;
    private readonly IJiraClient _jiraClient;
    private readonly IAuditWriter _audit;
    private readonly JiraAuthorization _authorization;
    private readonly JiraClientConfigurationProvider
        _configurationProvider;

    public JiraConnectionService(
        NexaHRDbContext db,
        JiraAuthorization authorization,
        JiraClientConfigurationProvider configurationProvider,
        IJiraClient jiraClient,
        IAuditWriter audit)
    {
        _db = db;
        _authorization = authorization;
        _configurationProvider = configurationProvider;
        _jiraClient = jiraClient;
        _audit = audit;
    }

    public async Task<JiraServiceResult<JiraConnectionDto>>
        GetConnectionAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default)
    {
        var authorization =
            await _authorization.AuthorizeConnectionReadAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.Allowed)
        {
            return JiraServiceResult<JiraConnectionDto>
                .Failure(
                    authorization.StatusCode,
                    authorization.ErrorCode ??
                        JiraErrorCodes.Forbidden,
                    "Jira connection access denied.");
        }

        var connection = await _db.JiraConnections
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.IsActive,
                cancellationToken);

        return JiraServiceResult<JiraConnectionDto>
            .Success(
                await BuildConnectionDtoAsync(
                    connection,
                    authorization.HasIntegrationPermission,
                    cancellationToken));
    }

    private async Task<JiraConnectionDto>
        BuildConnectionDtoAsync(
            JiraConnection? connection,
            bool canManage,
            CancellationToken cancellationToken)
    {
        var credentialsAvailable =
            _configurationProvider.TryGetConfiguration(
                out var settings);

        if (connection is null)
        {
            return new JiraConnectionDto(
                ConnectionId: null,
                IsConfigured: false,
                SiteUrl: null,
                ProjectId: null,
                ProjectKey: null,
                ConfigurationVersion: null,
                ConnectionStatus: "NotConfigured",
                LastSyncStatus: null,
                LastSuccessfulSyncAtUtc: null,
                LastSyncCompletedAtUtc: null,
                LastSyncErrorCode: null,
                IsStale: true,
                CanManage: canManage);
        }

        var configurationMatches =
            credentialsAvailable &&
            settings is not null &&
            string.Equals(
                connection.CloudId,
                settings.CloudId.ToString("D"),
                StringComparison.OrdinalIgnoreCase) &&
            string.Equals(
                connection.SiteUrl,
                settings.SiteUri.AbsoluteUri,
                StringComparison.OrdinalIgnoreCase) &&
            settings.IsProjectAuthorized(
                connection.ProjectKey);

        var connectionStatus =
            !credentialsAvailable
                ? "CredentialsUnavailable"
                : !configurationMatches
                    ? "ConfigurationMismatch"
                    : "Configured";

        var lastRun = await _db.JiraSyncRuns
            .AsNoTracking()
            .Where(x =>
                x.JiraConnectionId == connection.Id &&
                x.ConfigurationVersion ==
                    connection.ConfigurationVersion &&
                x.Scope == JiraSyncScopes.Project)
            .OrderByDescending(x => x.RequestedAtUtc)
            .ThenByDescending(x => x.Id)
            .Select(x => new
            {
                x.Status,
                x.CompletedAtUtc,
                x.ErrorCode
            })
            .FirstOrDefaultAsync(cancellationToken);

        var lastSuccessfulSync =
            connection.LastSuccessfulSyncAtUtc;

        var isStale =
            !configurationMatches ||
            lastSuccessfulSync is null ||
            lastSuccessfulSync.Value <=
                DateTime.UtcNow.AddMinutes(
                    -JiraIntegrationLimits.StaleAfterMinutes);

        return new JiraConnectionDto(
            ConnectionId: connection.Id,
            IsConfigured: true,
            SiteUrl: connection.SiteUrl,
            ProjectId: connection.ProjectId,
            ProjectKey: connection.ProjectKey,
            ConfigurationVersion:
                connection.ConfigurationVersion,
            ConnectionStatus: connectionStatus,
            LastSyncStatus: lastRun?.Status,
            LastSuccessfulSyncAtUtc: lastSuccessfulSync,
            LastSyncCompletedAtUtc:
                lastRun?.CompletedAtUtc,
            LastSyncErrorCode: lastRun?.ErrorCode,
            IsStale: isStale,
            CanManage: canManage);
    }

    public async Task<JiraServiceResult<JiraConnectionDto>>
        UpdateConnectionAsync(
            Guid actorUserId,
            UpdateJiraConnectionRequest request,
            CancellationToken cancellationToken = default)
    {
        try
        {
            return await UpdateConnectionCoreAsync(
                actorUserId,
                request,
                cancellationToken);
        }
        catch (OperationCanceledException)
        {
            _db.ChangeTracker.Clear();
            throw;
        }
        catch (DbUpdateConcurrencyException)
        {
            _db.ChangeTracker.Clear();

            return ConnectionFailure(
                409,
                JiraErrorCodes.ConcurrencyConflict,
                "Connection changed. Refresh and retry.");
        }
        catch (Exception ex) when (IsSqlConflict(ex))
        {
            _db.ChangeTracker.Clear();

            return ConnectionFailure(
                409,
                JiraErrorCodes.ConcurrencyConflict,
                "Connection changed. Refresh and retry.");
        }
        catch (DbUpdateException)
        {
            _db.ChangeTracker.Clear();

            return ConnectionFailure(
                500,
                JiraErrorCodes.Unavailable,
                "Unable to save Jira connection.");
        }
        catch (System.Data.Common.DbException)
        {
            _db.ChangeTracker.Clear();

            return ConnectionFailure(
                503,
                JiraErrorCodes.Unavailable,
                "Unable to confirm connection update. Refresh before retrying.");
        }
        catch (InvalidOperationException)
        {
            _db.ChangeTracker.Clear();

            return ConnectionFailure(
                500,
                JiraErrorCodes.Unavailable,
                "Unable to complete connection update.");
        }
    }

    private async Task<JiraServiceResult<JiraConnectionDto>>
        UpdateConnectionCoreAsync(
            Guid actorUserId,
            UpdateJiraConnectionRequest request,
            CancellationToken cancellationToken)
    {
        var authorization =
            await _authorization.AuthorizeManagementAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.Allowed)
        {
            return ConnectionFailure(
                authorization.StatusCode,
                authorization.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira connection management access denied.");
        }

        if (request is null ||
            string.IsNullOrWhiteSpace(request.SiteUrl) ||
            request.SiteUrl.Length > 500 ||
            string.IsNullOrWhiteSpace(request.ProjectKey) ||
            request.ProjectKey.Length > 100 ||
            request.ExpectedConfigurationVersion < 0)
        {
            return ConnectionFailure(
                400,
                JiraErrorCodes.ValidationFailed,
                "Invalid Jira connection settings.");
        }

        if (!Uri.TryCreate(
                request.SiteUrl.Trim(),
                UriKind.Absolute,
                out var requestedSite) ||
            requestedSite.Scheme != Uri.UriSchemeHttps ||
            !requestedSite.IsDefaultPort ||
            !string.IsNullOrEmpty(requestedSite.UserInfo) ||
            !string.IsNullOrEmpty(requestedSite.Query) ||
            !string.IsNullOrEmpty(requestedSite.Fragment) ||
            requestedSite.AbsolutePath != "/")
        {
            return ConnectionFailure(
                400,
                JiraErrorCodes.ValidationFailed,
                "Invalid Jira site URL.");
        }

        var projectKey = request.ProjectKey.Trim();

        if (!System.Text.RegularExpressions.Regex.IsMatch(
                projectKey,
                @"\A[A-Z][A-Z0-9_]{0,99}\z",
                System.Text.RegularExpressions.RegexOptions.CultureInvariant))
        {
            return ConnectionFailure(
                400,
                JiraErrorCodes.ValidationFailed,
                "Invalid Jira project key.");
        }

        if (!_configurationProvider.TryGetConfiguration(
                out var settings) ||
            settings is null)
        {
            return ConnectionFailure(
                503,
                JiraErrorCodes.CredentialsUnavailable,
                "Jira server configuration is unavailable.");
        }

        if (!string.Equals(
                requestedSite.AbsoluteUri,
                settings.SiteUri.AbsoluteUri,
                StringComparison.OrdinalIgnoreCase) ||
            !settings.IsProjectAuthorized(projectKey))
        {
            return ConnectionFailure(
                403,
                JiraErrorCodes.Forbidden,
                "Jira site or project is not authorized.");
        }

        var observedVersion = await _db.JiraConnections
            .AsNoTracking()
            .Where(x => x.IsActive)
            .Select(x => (long?)x.ConfigurationVersion)
            .SingleOrDefaultAsync(cancellationToken);

        if ((observedVersion ?? 0) !=
            request.ExpectedConfigurationVersion)
        {
            return ConnectionFailure(
                409,
                JiraErrorCodes.ConcurrencyConflict,
                "Connection changed. Refresh and retry.");
        }

        // Verify Jira project before opening the SQL transaction.
        var projectResult = await _jiraClient.GetProjectAsync(
            projectKey,
            cancellationToken);

        if (!projectResult.IsSuccess ||
            projectResult.Value is null)
        {
            var errorCode = projectResult.ErrorCode ??
                JiraErrorCodes.Unavailable;

            var statusCode = errorCode switch
            {
                JiraErrorCodes.ProjectNotFound => 404,
                JiraErrorCodes.Forbidden => 403,
                JiraErrorCodes.RateLimited => 429,
                JiraErrorCodes.Timeout => 504,
                JiraErrorCodes.InvalidResponse => 502,
                _ => 503
            };

            return ConnectionFailure(
                statusCode,
                errorCode,
                "Unable to verify the authorized Jira project.");
        }

        var project = projectResult.Value;

        if (string.IsNullOrWhiteSpace(project.Id) ||
            project.Id.Length > 100 ||
            !string.Equals(
                project.Key,
                projectKey,
                StringComparison.Ordinal))
        {
            return ConnectionFailure(
                502,
                JiraErrorCodes.InvalidResponse,
                "Jira returned invalid project metadata.");
        }

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        authorization =
            await _authorization.AuthorizeManagementAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.Allowed)
        {
            return ConnectionFailure(
                authorization.StatusCode,
                authorization.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira connection management access denied.");
        }

        if (!_configurationProvider.TryGetConfiguration(
                out var currentSettings) ||
            currentSettings is null ||
            currentSettings.CloudId != settings.CloudId ||
            currentSettings.SiteUri != settings.SiteUri ||
            !currentSettings.IsProjectAuthorized(projectKey) ||
            !string.Equals(
                currentSettings.Email,
                settings.Email,
                StringComparison.Ordinal) ||
            !string.Equals(
                currentSettings.ApiToken,
                settings.ApiToken,
                StringComparison.Ordinal))
        {
            return ConnectionFailure(
                409,
                JiraErrorCodes.ConfigurationChanged,
                "Jira server configuration changed. Retry.");
        }

        var connection = await _db.JiraConnections
            .SingleOrDefaultAsync(
                x => x.IsActive,
                cancellationToken);

        if ((connection?.ConfigurationVersion ?? 0) !=
            request.ExpectedConfigurationVersion)
        {
            return ConnectionFailure(
                409,
                JiraErrorCodes.ConcurrencyConflict,
                "Connection changed. Refresh and retry.");
        }

        var now = DateTime.UtcNow;

        var cloudId = settings.CloudId.ToString("D");
        var siteUrl = settings.SiteUri.AbsoluteUri;

        var isCreating = connection is null;

        var auditAction = isCreating
            ? "JiraConnectionCreated"
            : "JiraConnectionUpdated";

        if (connection is null)
        {
            connection = new JiraConnection
            {
                Id = Guid.NewGuid(),
                CloudId = cloudId,
                SiteUrl = siteUrl,
                ProjectId = project.Id,
                ProjectKey = project.Key,
                IsActive = true,
                ConfigurationVersion = 1,
                CreatedAtUtc = now,
                CreatedByUserId = actorUserId
            };

            _db.JiraConnections.Add(connection);
        }
        else
        {
            var siteChanged =
                !string.Equals(
                    connection.CloudId,
                    cloudId,
                    StringComparison.OrdinalIgnoreCase) ||
                !string.Equals(
                    connection.SiteUrl,
                    siteUrl,
                    StringComparison.OrdinalIgnoreCase);

            var projectChanged =
                !string.Equals(
                    connection.ProjectId,
                    project.Id,
                    StringComparison.Ordinal) ||
                !string.Equals(
                    connection.ProjectKey,
                    project.Key,
                    StringComparison.Ordinal);

            if (!siteChanged && !projectChanged)
            {
                var unchanged =
                    await BuildConnectionDtoAsync(
                        connection,
                        true,
                        cancellationToken);

                await transaction.CommitAsync(
                    CancellationToken.None);

                return JiraServiceResult<JiraConnectionDto>
                    .Success(unchanged);
            }

            if (connection.ConfigurationVersion ==
                long.MaxValue)
            {
                return ConnectionFailure(
                    409,
                    JiraErrorCodes.ConcurrencyConflict,
                    "Connection version limit reached.");
            }

            var oldVersion =
                connection.ConfigurationVersion;

            var obsoleteRuns = await _db.JiraSyncRuns
                .Where(x =>
                    x.JiraConnectionId == connection.Id &&
                    x.ConfigurationVersion == oldVersion &&
                    (x.Status == JiraSyncStatuses.Pending ||
                     x.Status == JiraSyncStatuses.Running))
                .ToListAsync(cancellationToken);

            foreach (var run in obsoleteRuns)
            {
                run.Status = JiraSyncStatuses.Superseded;
                run.CompletedAtUtc = now;
                run.ErrorCode =
                    JiraErrorCodes.ConfigurationChanged;
            }

            if (siteChanged)
            {
                var mappings = await _db.JiraEmployeeMappings
                    .Where(x =>
                        x.JiraConnectionId == connection.Id &&
                        x.IsActive)
                    .ToListAsync(cancellationToken);

                if (mappings.Any(
                        x => x.MappingVersion == long.MaxValue))
                {
                    _db.ChangeTracker.Clear();

                    return ConnectionFailure(
                        409,
                        JiraErrorCodes.ConcurrencyConflict,
                        "Mapping version limit reached.");
                }

                foreach (var mapping in mappings)
                {
                    mapping.IsActive = false;
                    mapping.MappingVersion++;
                    mapping.UpdatedAtUtc = now;
                    mapping.UpdatedByUserId = actorUserId;
                }
            }

            // New configuration version invalidates old cache visibility.
            connection.CloudId = cloudId;
            connection.SiteUrl = siteUrl;
            connection.ProjectId = project.Id;
            connection.ProjectKey = project.Key;
            connection.ConfigurationVersion++;
            connection.LastSuccessfulSyncAtUtc = null;
            connection.UpdatedAtUtc = now;
            connection.UpdatedByUserId = actorUserId;
        }

        _audit.StageEvent(new AuditWriteRequest
        {
            ActorUserId = actorUserId,
            ActorRole = AppRoles.HRManager,
            Module = "Jira",
            Action = auditAction,
            EntityType = "JiraConnection",
            EntityId = connection.Id,
            Outcome = "success"
        });

        await _db.SaveChangesAsync(cancellationToken);

        var response = await BuildConnectionDtoAsync(
            connection,
            true,
            cancellationToken);

        await transaction.CommitAsync(
            CancellationToken.None);

        return JiraServiceResult<JiraConnectionDto>
            .Success(response);
    }

    private static JiraServiceResult<JiraConnectionDto>
        ConnectionFailure(
            int statusCode,
            string errorCode,
            string message)
    {
        return JiraServiceResult<JiraConnectionDto>
            .Failure(statusCode, errorCode, message);
    }

    private static bool IsSqlConflict(Exception exception)
    {
        for (Exception? current = exception;
             current is not null;
             current = current.InnerException)
        {
            if (current is SqlException sql &&
                sql.Number is 1205 or 1222 or 2601 or 2627)
            {
                return true;
            }
        }

        return false;
    }
}
