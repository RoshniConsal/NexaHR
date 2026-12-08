using System.Data;
using System.Data.Common;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Jira;

internal sealed class JiraTaskService : IJiraTaskService
{
    private readonly NexaHRDbContext _db;
    private readonly JiraEmployeeDisclosurePolicy
        _disclosurePolicy;
    private readonly JiraAuthorization _authorization;
    private readonly JiraClientConfigurationProvider
        _configurationProvider;

    public JiraTaskService(
        NexaHRDbContext db,
        JiraAuthorization authorization,
        JiraClientConfigurationProvider configurationProvider,
        JiraEmployeeDisclosurePolicy disclosurePolicy)
    {
        _db = db;
        _disclosurePolicy = disclosurePolicy;
        _authorization = authorization;
        _configurationProvider = configurationProvider;
    }

    public async Task<JiraServiceResult<JiraTasksResponse>>
        GetTasksAsync(
            Guid actorUserId,
            int page = 1,
            int pageSize = 50,
            Guid? runId = null,
            CancellationToken cancellationToken = default)
    {
        try
        {
            return await ReadAsync(
                actorUserId,
                page,
                pageSize,
                runId,
                cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (DbException)
        {
            return Fail(
                503,
                JiraErrorCodes.Unavailable,
                "Jira tasks are temporarily unavailable.");
        }
    }

    private async Task<JiraServiceResult<JiraTasksResponse>>
        ReadAsync(
            Guid actorUserId,
            int page,
            int pageSize,
            Guid? runId,
            CancellationToken cancellationToken)
    {
        var actor = await _authorization
            .AuthorizeTaskAccessAsync(
                actorUserId,
                cancellationToken);

        if (!actor.Allowed)
        {
            return Fail(
                actor.StatusCode,
                actor.ErrorCode ?? JiraErrorCodes.Forbidden,
                "Jira task access is not permitted.");
        }

        if (page < 1 ||
            page > 2000 ||
            pageSize < 1 ||
            pageSize > 100 ||
            runId == Guid.Empty)
        {
            return Fail(
                400,
                JiraErrorCodes.ValidationFailed,
                "Invalid pagination or sync run identifier.");
        }

        _db.ChangeTracker.Clear();

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        actor = await _authorization
            .AuthorizeTaskAccessAsync(
                actorUserId,
                cancellationToken);

        if (!actor.Allowed)
        {
            return Fail(
                actor.StatusCode,
                actor.ErrorCode ?? JiraErrorCodes.Forbidden,
                "Jira task access is not permitted.");
        }

        var connection = await _db.JiraConnections
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.IsActive,
                cancellationToken);

        if (connection is null)
        {
            return runId.HasValue
                ? MissingRun()
                : Empty(
                    page,
                    pageSize,
                    "NotConfigured",
                    false);
        }

        if (!_configurationProvider.TryGetConfiguration(
                out var settings) ||
            settings is null)
        {
            return runId.HasValue
                ? MissingRun()
                : Empty(
                    page,
                    pageSize,
                    "CredentialsUnavailable",
                    false);
        }

        if (!Guid.TryParse(
                connection.CloudId,
                out var cloudId) ||
            cloudId != settings.CloudId ||
            !string.Equals(
                connection.SiteUrl.TrimEnd('/'),
                settings.SiteUri.AbsoluteUri.TrimEnd('/'),
                StringComparison.OrdinalIgnoreCase) ||
            !settings.IsProjectAuthorized(
                connection.ProjectKey))
        {
            return runId.HasValue
                ? MissingRun()
                : Empty(
                    page,
                    pageSize,
                    "ConfigurationMismatch",
                    false);
        }

        IQueryable<JiraSyncRun> runs =
            _db.JiraSyncRuns
                .AsNoTracking()
                .Where(x =>
                    x.JiraConnectionId == connection.Id &&
                    x.ConfigurationVersion ==
                        connection.ConfigurationVersion);

        JiraEmployeeMapping? mapping = null;

        if (actor.Role == AppRoles.Employee)
        {
            if (!actor.EmployeeId.HasValue)
            {
                return Fail(
                    403,
                    JiraErrorCodes.Forbidden,
                    "Employee task access is not permitted.");
            }

            mapping = await _db.JiraEmployeeMappings
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x =>
                        x.JiraConnectionId == connection.Id &&
                        x.EmployeeId == actor.EmployeeId.Value &&
                        x.IsActive,
                    cancellationToken);

            if (mapping is null)
            {
                return runId.HasValue
                    ? MissingRun()
                    : Empty(
                        page,
                        pageSize,
                        "Configured",
                        true);
            }

            // Require explicit approval for this
            // Jira Cloud site and project.
            if (!_disclosurePolicy.IsApproved(connection))
            {
                return Fail(
                    403,
                    JiraErrorCodes.Forbidden,
                    "Employee Jira task disclosure is not enabled.");
            }

            var mappingId = mapping.Id;
            var mappingVersion = mapping.MappingVersion;

            runs = runs.Where(x =>
                x.Scope == JiraSyncScopes.Employee &&
                x.JiraEmployeeMappingId == mappingId &&
                x.MappingVersion == mappingVersion &&
                x.RequestedByUserId == actorUserId);
        }
        else if (actor.Role == AppRoles.HRManager)
        {
            runs = runs.Where(x =>
                x.Scope == JiraSyncScopes.Project);
        }
        else
        {
            return Fail(
                403,
                JiraErrorCodes.Forbidden,
                "Jira task access is not permitted.");
        }

        JiraSyncRun? requestedRun = null;

        if (runId.HasValue)
        {
            requestedRun = await runs
                .SingleOrDefaultAsync(
                    x => x.Id == runId.Value,
                    cancellationToken);

            if (requestedRun is null)
            {
                return MissingRun();
            }
        }

        var latestRun = await runs
            .OrderByDescending(x => x.RequestedAtUtc)
            .ThenByDescending(x => x.Id)
            .FirstOrDefaultAsync(cancellationToken);

        var successfulRun = await runs
            .Where(x =>
                x.Status == JiraSyncStatuses.Succeeded &&
                x.CompletedAtUtc.HasValue)
            .OrderByDescending(x => x.CompletedAtUtc)
            .ThenByDescending(x => x.Id)
            .FirstOrDefaultAsync(cancellationToken);

        IReadOnlyList<JiraTaskDto> tasks =
            Array.Empty<JiraTaskDto>();

        var totalCount = 0;

        if (successfulRun is not null)
        {
            var issues = _db.JiraCachedIssues
                .AsNoTracking()
                .Where(x =>
                    x.JiraConnectionId == connection.Id &&
                    x.ConfigurationVersion ==
                        connection.ConfigurationVersion &&
                    x.JiraSyncRunId == successfulRun.Id &&
                    x.ProjectId == connection.ProjectId &&
                    x.ProjectKey == connection.ProjectKey);

            if (mapping is not null)
            {
                var accountId = mapping.JiraAccountId;

                issues = issues.Where(x =>
                    x.AssigneeAccountId != null &&
                    EF.Functions.Collate(
                        x.AssigneeAccountId,
                        "Latin1_General_100_BIN2") == accountId &&
                    EF.Functions.DataLength(x.AssigneeAccountId) ==
                        accountId.Length * 2);
            }

            totalCount = await issues.CountAsync(
                cancellationToken);

            var rows = await issues
                .OrderBy(x => x.IssueKey)
                .ThenBy(x => x.Id)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync(cancellationToken);

            tasks = rows
                .Where(x =>
                    mapping is null ||
                    string.Equals(
                        x.AssigneeAccountId,
                        mapping.JiraAccountId,
                        StringComparison.Ordinal))
                .Select(x => new JiraTaskDto(
                    x.IssueKey,
                    x.Summary,
                    x.Status,
                    x.Priority,
                    x.ProjectKey,
                    x.DueDate,
                    settings.SiteUri.AbsoluteUri.TrimEnd('/') +
                    "/browse/" +
                    Uri.EscapeDataString(x.IssueKey)))
                .ToArray();
        }

        var lastSuccess = successfulRun?.CompletedAtUtc;

        var stale =
            !lastSuccess.HasValue ||
            lastSuccess.Value <
                DateTime.UtcNow.AddMinutes(
                    -JiraIntegrationLimits.StaleAfterMinutes) ||
            (latestRun is not null &&
             latestRun.Status != JiraSyncStatuses.Succeeded);

        var response = new JiraTasksResponse(
            tasks,
            page,
            pageSize,
            totalCount,
            "Configured",
            false,
            stale,
            lastSuccess,
            latestRun is null
                ? null
                : JiraSyncService.ToDto(latestRun),
            requestedRun is null
                ? null
                : JiraSyncService.ToDto(requestedRun),
            connection.ConfigurationVersion,
            mapping?.MappingVersion);

        await transaction.CommitAsync(
            CancellationToken.None);

        return JiraServiceResult<JiraTasksResponse>
            .Success(response);
    }

    private static JiraServiceResult<JiraTasksResponse>
        Empty(
            int page,
            int pageSize,
            string status,
            bool mappingRequired)
    {
        return JiraServiceResult<JiraTasksResponse>
            .Success(
                new JiraTasksResponse(
                    Array.Empty<JiraTaskDto>(),
                    page,
                    pageSize,
                    0,
                    status,
                    mappingRequired,
                    true,
                    null,
                    null,
                    null));
    }

    private static JiraServiceResult<JiraTasksResponse>
        MissingRun()
    {
        return Fail(
            404,
            JiraErrorCodes.SyncRunNotFound,
            "Sync run was not found.");
    }

    private static JiraServiceResult<JiraTasksResponse>
        Fail(
            int status,
            string code,
            string message)
    {
        return JiraServiceResult<JiraTasksResponse>
            .Failure(status, code, message);
    }
}
