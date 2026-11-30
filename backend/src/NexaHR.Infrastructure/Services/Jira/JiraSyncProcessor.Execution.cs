using System.Data;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Jira;

internal sealed partial class JiraSyncProcessor
    : IJiraSyncProcessor
{
    public async Task<bool> ProcessNextAsync(
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        if (await RecoverExpiredRunAsync(
                cancellationToken))
        {
            return true;
        }

        var context = await ClaimNextAsync(
            cancellationToken);

        if (context is null)
        {
            return false;
        }

        JiraSyncFetchResult result;

        try
        {
            result = await _fetcher.FetchAsync(
                context.ProjectId,
                context.ProjectKey,
                context.AssigneeAccountId,
                cancellationToken);
        }
        catch (OperationCanceledException)
            when (cancellationToken.IsCancellationRequested)
        {
            // Leave the claimed run recoverable.
            // Never publish a cancelled fetch.
            throw;
        }
        catch (Exception)
        {
            result = new JiraSyncFetchResult(
                false,
                Array.Empty<JiraIssueInfo>(),
                0,
                0,
                JiraErrorCodes.Unavailable);
        }

        cancellationToken.ThrowIfCancellationRequested();

        await CompleteRunAsync(
            context,
            result,
            cancellationToken);

        return true;
    }

    private async Task CompleteRunAsync(
        SyncContext context,
        JiraSyncFetchResult result,
        CancellationToken cancellationToken)
    {
        _db.ChangeTracker.Clear();

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        var run = await _db.JiraSyncRuns
            .SingleOrDefaultAsync(
                x => x.Id == context.RunId,
                cancellationToken);

        if (run is null ||
            run.Status != JiraSyncStatuses.Running ||
            run.StartedAtUtc != context.StartedAtUtc)
        {
            // A different transaction already invalidated
            // or completed this run.
            return;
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
                result.PagesFetched,
                result.IssuesFetched);
        }
        else if (!result.IsSuccess)
        {
            SetTerminalState(
                run,
                JiraSyncStatuses.Failed,
                result.ErrorCode ??
                    JiraErrorCodes.Unavailable,
                result.PagesFetched,
                result.IssuesFetched);
        }
        else
        {
            var connection = validation.Connection!;
            var mapping = validation.Mapping;

            var sameContext =
                connection.Id == context.ConnectionId &&
                connection.ConfigurationVersion ==
                    context.ConfigurationVersion &&
                connection.ProjectId == context.ProjectId &&
                connection.ProjectKey == context.ProjectKey &&
                mapping?.Id == context.MappingId &&
                mapping?.MappingVersion ==
                    context.MappingVersion &&
                string.Equals(
                    mapping?.JiraAccountId,
                    context.AssigneeAccountId,
                    StringComparison.Ordinal);

            if (!sameContext)
            {
                SetTerminalState(
                    run,
                    JiraSyncStatuses.Superseded,
                    JiraErrorCodes.ConfigurationChanged,
                    result.PagesFetched,
                    result.IssuesFetched);
            }
            else
            {
                await PublishSnapshotAsync(
                    run,
                    result,
                    cancellationToken);
            }
        }

        StageTerminalAudit(run);

        await _db.SaveChangesAsync(
            cancellationToken);

        await transaction.CommitAsync(
            CancellationToken.None);
    }

    private async Task PublishSnapshotAsync(
        JiraSyncRun run,
        JiraSyncFetchResult result,
        CancellationToken cancellationToken)
    {
        if (!result.IsSuccess ||
            result.ErrorCode is not null ||
            result.PagesFetched < 1 ||
            result.PagesFetched >
                JiraIntegrationLimits.MaximumPages ||
            result.Issues.Count >
                JiraIntegrationLimits.MaximumIssues ||
            result.Issues.Count > result.IssuesFetched)
        {
            throw new InvalidOperationException(
                "Invalid Jira snapshot publication.");
        }

        var now = DateTime.UtcNow;

        foreach (var issue in result.Issues)
        {
            cancellationToken.ThrowIfCancellationRequested();

            _db.JiraCachedIssues.Add(
                new JiraCachedIssue
                {
                    JiraConnectionId =
                        run.JiraConnectionId,
                    ConfigurationVersion =
                        run.ConfigurationVersion,
                    JiraSyncRunId = run.Id,
                    JiraIssueId = issue.Id,
                    IssueKey = issue.Key,
                    Summary = issue.Summary,
                    Status = issue.Status,
                    Priority = issue.Priority,
                    ProjectId = issue.ProjectId,
                    ProjectKey = issue.ProjectKey,
                    AssigneeAccountId =
                        issue.AssigneeAccountId,
                    DueDate = issue.DueDate,
                    CachedAtUtc = now
                });
        }

        SetTerminalState(
            run,
            JiraSyncStatuses.Succeeded,
            null,
            result.PagesFetched,
            result.IssuesFetched);

        if (run.Scope == JiraSyncScopes.Project)
        {
            var connection = await _db.JiraConnections
                .SingleAsync(
                    x =>
                        x.Id == run.JiraConnectionId &&
                        x.IsActive &&
                        x.ConfigurationVersion ==
                            run.ConfigurationVersion,
                    cancellationToken);

            if (connection.LastSuccessfulSyncAtUtc is null ||
                connection.LastSuccessfulSyncAtUtc <
                    run.CompletedAtUtc)
            {
                connection.LastSuccessfulSyncAtUtc =
                    run.CompletedAtUtc;
            }
        }

        // Historical snapshots are retained.
        // Readers must select exactly one current,
        // successful, authorized snapshot.
    }

    private async Task<bool> RecoverExpiredRunAsync(
        CancellationToken cancellationToken)
    {
        _db.ChangeTracker.Clear();

        var cutoff = DateTime.UtcNow.AddSeconds(
            -(JiraIntegrationLimits
                .MaximumSyncDurationSeconds + 120));

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        var run = await _db.JiraSyncRuns
            .Where(x =>
                x.Status == JiraSyncStatuses.Running &&
                (x.StartedAtUtc == null ||
                 x.StartedAtUtc < cutoff))
            .OrderBy(x => x.RequestedAtUtc)
            .ThenBy(x => x.Id)
            .FirstOrDefaultAsync(
                cancellationToken);

        if (run is null)
        {
            return false;
        }

        SetTerminalState(
            run,
            JiraSyncStatuses.Failed,
            JiraErrorCodes.Timeout,
            run.PagesFetched,
            run.IssuesFetched);

        StageTerminalAudit(run);

        await _db.SaveChangesAsync(
            cancellationToken);

        await transaction.CommitAsync(
            CancellationToken.None);

        return true;
    }

    private void StageTerminalAudit(
        JiraSyncRun run)
    {
        var action = run.Status switch
        {
            JiraSyncStatuses.Succeeded =>
                "JiraSyncCompleted",

            JiraSyncStatuses.Failed =>
                "JiraSyncFailed",

            JiraSyncStatuses.Superseded =>
                "JiraSyncSuperseded",

            _ => throw new InvalidOperationException(
                "Sync run is not terminal.")
        };

        _auditWriter.StageEvent(
            new AuditWriteRequest
            {
                ActorUserId =
                    run.RequestedByUserId,
                ActorRole =
                    run.RequestedByRole,
                Module = "Jira",
                Action = action,
                EntityType = "JiraSyncRun",
                EntityId = run.Id,
                Outcome =
                    run.Status == JiraSyncStatuses.Succeeded
                        ? "success"
                        : "failure"
            });
    }
}
