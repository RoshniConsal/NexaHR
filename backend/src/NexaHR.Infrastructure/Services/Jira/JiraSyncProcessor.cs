using System.Data;
using NexaHR.Application.Interfaces.Audit;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Jira;

internal sealed partial class JiraSyncProcessor
{
    private readonly NexaHRDbContext _db;
    private readonly JiraEmployeeDisclosurePolicy
        _disclosurePolicy;
    private readonly JiraAuthorization _authorization;
    private readonly JiraClientConfigurationProvider
        _configurationProvider;
    private readonly JiraSyncPageFetcher _fetcher;
    private readonly IAuditWriter _auditWriter;

    public JiraSyncProcessor(
        NexaHRDbContext db,
        JiraAuthorization authorization,
        JiraClientConfigurationProvider configurationProvider,
        JiraEmployeeDisclosurePolicy disclosurePolicy,
        IJiraClient jiraClient,
        IAuditWriter auditWriter)
    {
        _db = db;
        _disclosurePolicy = disclosurePolicy;
        _authorization = authorization;
        _configurationProvider = configurationProvider;
        _fetcher = new JiraSyncPageFetcher(jiraClient);
        _auditWriter = auditWriter;
    }

    private sealed record SyncContext(
        Guid RunId,
        Guid ConnectionId,
        long ConfigurationVersion,
        string ProjectId,
        string ProjectKey,
        Guid? MappingId,
        long? MappingVersion,
        string? AssigneeAccountId,
        DateTime StartedAtUtc);

    private sealed record SyncValidation(
        bool IsValid,
        string? ErrorCode,
        bool Superseded,
        JiraConnection? Connection,
        JiraEmployeeMapping? Mapping);

    private async Task<SyncContext?>
        ClaimNextAsync(
            CancellationToken cancellationToken)
    {
        _db.ChangeTracker.Clear();

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        var run = await _db.JiraSyncRuns
            .Where(x =>
                x.Status == JiraSyncStatuses.Pending)
            .OrderBy(x => x.RequestedAtUtc)
            .ThenBy(x => x.Id)
            .FirstOrDefaultAsync(
                cancellationToken);

        if (run is null)
        {
            return null;
        }

        var validation = await ValidateRunAsync(
            run,
            cancellationToken);

        if (!validation.IsValid)
        {
            SetTerminalState(
                run,
                validation.Superseded
                    ? JiraSyncStatuses.Superseded
                    : JiraSyncStatuses.Failed,
                validation.ErrorCode ??
                    JiraErrorCodes.Unavailable,
                0,
                0);

            StageTerminalAudit(run);

            await _db.SaveChangesAsync(
                cancellationToken);

            await transaction.CommitAsync(
                CancellationToken.None);

            return null;
        }

        var connection = validation.Connection!;
        var mapping = validation.Mapping;

        var now = DateTime.UtcNow;

        run.Status = JiraSyncStatuses.Running;
        run.StartedAtUtc = now;
        run.CompletedAtUtc = null;
        run.ErrorCode = null;

        await _db.SaveChangesAsync(
            cancellationToken);

        var context = new SyncContext(
            run.Id,
            connection.Id,
            connection.ConfigurationVersion,
            connection.ProjectId,
            connection.ProjectKey,
            mapping?.Id,
            mapping?.MappingVersion,
            mapping?.JiraAccountId,
            now);

        await transaction.CommitAsync(
            CancellationToken.None);

        return context;
    }

    private async Task<SyncValidation>
        ValidateRunAsync(
            JiraSyncRun run,
            CancellationToken cancellationToken)
    {
        var connection = await _db.JiraConnections
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x =>
                    x.Id == run.JiraConnectionId &&
                    x.IsActive,
                cancellationToken);

        if (connection is null ||
            connection.ConfigurationVersion !=
                run.ConfigurationVersion)
        {
            return Invalid(
                JiraErrorCodes.ConfigurationChanged,
                true);
        }

        if (!_configurationProvider.TryGetConfiguration(
                out var settings) ||
            settings is null)
        {
            return Invalid(
                JiraErrorCodes.CredentialsUnavailable);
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
            return Invalid(
                JiraErrorCodes.ConfigurationChanged,
                true);
        }

        var actor =
            await _authorization.AuthorizeTaskAccessAsync(
                run.RequestedByUserId,
                cancellationToken);

        if (!actor.Allowed ||
            actor.Role != run.RequestedByRole)
        {
            return Invalid(
                JiraErrorCodes.Forbidden);
        }

        if (run.Scope == JiraSyncScopes.Project)
        {
            if (actor.Role != AppRoles.HRManager ||
                !actor.HasIntegrationPermission ||
                run.JiraEmployeeMappingId.HasValue ||
                run.MappingVersion.HasValue)
            {
                return Invalid(
                    JiraErrorCodes.Forbidden);
            }

            return new SyncValidation(
                true,
                null,
                false,
                connection,
                null);
        }

        if (run.Scope != JiraSyncScopes.Employee ||
            actor.Role != AppRoles.Employee ||
            !actor.EmployeeId.HasValue ||
            !run.JiraEmployeeMappingId.HasValue ||
            !run.MappingVersion.HasValue)
        {
            return Invalid(
                JiraErrorCodes.Forbidden);
        }

        if (!_disclosurePolicy.IsApproved(connection))
        {
            return Invalid(
                JiraErrorCodes.Forbidden);
        }

        var mapping = await _db.JiraEmployeeMappings
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x =>
                    x.Id ==
                        run.JiraEmployeeMappingId.Value &&
                    x.JiraConnectionId == connection.Id &&
                    x.EmployeeId ==
                        actor.EmployeeId.Value &&
                    x.IsActive,
                cancellationToken);

        if (mapping is null ||
            mapping.MappingVersion != run.MappingVersion)
        {
            return Invalid(
                JiraErrorCodes.MappingChanged,
                true);
        }

        if (string.IsNullOrWhiteSpace(
                mapping.JiraAccountId))
        {
            return Invalid(
                JiraErrorCodes.MappingRequired);
        }

        return new SyncValidation(
            true,
            null,
            false,
            connection,
            mapping);
    }

    private static SyncValidation Invalid(
        string errorCode,
        bool superseded = false)
    {
        return new SyncValidation(
            false,
            errorCode,
            superseded,
            null,
            null);
    }

    private static void SetTerminalState(
        JiraSyncRun run,
        string status,
        string? errorCode,
        int pagesFetched,
        int issuesFetched)
    {
        if (status is not
            (JiraSyncStatuses.Succeeded or
             JiraSyncStatuses.Failed or
             JiraSyncStatuses.Superseded))
        {
            throw new ArgumentException(
                "Invalid terminal sync status.",
                nameof(status));
        }

        if (pagesFetched < 0 ||
            pagesFetched >
                JiraIntegrationLimits.MaximumPages ||
            issuesFetched < 0 ||
            issuesFetched >
                JiraIntegrationLimits.MaximumIssues)
        {
            throw new ArgumentOutOfRangeException(
                nameof(pagesFetched),
                "Invalid sync counters.");
        }

        if (status == JiraSyncStatuses.Succeeded &&
            errorCode is not null)
        {
            throw new ArgumentException(
                "Successful sync cannot contain an error.");
        }

        if (status != JiraSyncStatuses.Succeeded &&
            string.IsNullOrWhiteSpace(errorCode))
        {
            throw new ArgumentException(
                "Failed sync requires a safe error code.");
        }

        run.Status = status;
        run.ErrorCode = errorCode;
        run.PagesFetched = pagesFetched;
        run.IssuesFetched = issuesFetched;
        run.CompletedAtUtc = DateTime.UtcNow;
    }
}
