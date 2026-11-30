using System.Data;
using System.Data.Common;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Jira;

public sealed class JiraSyncService : IJiraSyncService
{
    private readonly NexaHRDbContext _db;
    private readonly JiraEmployeeDisclosurePolicy
        _disclosurePolicy;
    private readonly JiraAuthorization _authorization;
    private readonly JiraClientConfigurationProvider
        _configurationProvider;
    private readonly IAuditWriter _auditWriter;

    public JiraSyncService(
        NexaHRDbContext db,
        JiraAuthorization authorization,
        JiraClientConfigurationProvider configurationProvider,
        Microsoft.Extensions.Configuration.IConfiguration configuration,
        IAuditWriter auditWriter)
    {
        _db = db;
        _disclosurePolicy = new JiraEmployeeDisclosurePolicy(configuration);
        _authorization = authorization;
        _configurationProvider = configurationProvider;
        _auditWriter = auditWriter;
    }

    public async Task<JiraServiceResult<JiraSyncRunDto>>
        CreateSyncRunAsync(
            Guid actorUserId,
            CreateJiraSyncRunRequest request,
            CancellationToken cancellationToken = default)
    {
        try
        {
            return await CreateCoreAsync(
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

            return Failure(
                409,
                JiraErrorCodes.ConcurrencyConflict,
                "The sync state changed. Please retry.");
        }
        catch (Exception ex) when (IsSqlConflict(ex))
        {
            _db.ChangeTracker.Clear();

            return Failure(
                409,
                JiraErrorCodes.ConcurrencyConflict,
                "A concurrent sync request changed the state.");
        }
        catch (DbUpdateException)
        {
            _db.ChangeTracker.Clear();

            return Failure(
                500,
                JiraErrorCodes.Unavailable,
                "Unable to queue the Jira refresh.");
        }
        catch (DbException)
        {
            _db.ChangeTracker.Clear();

            return Failure(
                503,
                JiraErrorCodes.Unavailable,
                "Jira sync storage is temporarily unavailable.");
        }
        catch (InvalidOperationException)
        {
            _db.ChangeTracker.Clear();

            return Failure(
                500,
                JiraErrorCodes.Unavailable,
                "Unable to queue the Jira refresh.");
        }
    }

    private async Task<JiraServiceResult<JiraSyncRunDto>>
        CreateCoreAsync(
            Guid actorUserId,
            CreateJiraSyncRunRequest request,
            CancellationToken cancellationToken)
    {
        var actor =
            await _authorization.AuthorizeTaskAccessAsync(
                actorUserId,
                cancellationToken);

        if (!actor.Allowed)
        {
            return Failure(
                actor.StatusCode,
                actor.ErrorCode ?? JiraErrorCodes.Forbidden,
                "Jira refresh access denied.");
        }

        if (request is null ||
            request.ExpectedConfigurationVersion < 1 ||
            request.Scope is not
                (JiraSyncScopes.Project or
                 JiraSyncScopes.Employee))
        {
            return Failure(
                400,
                JiraErrorCodes.ValidationFailed,
                "Invalid Jira refresh request.");
        }

        if (actor.Role == AppRoles.HRManager)
        {
            if (!actor.HasIntegrationPermission)
            {
                return Failure(
                    403,
                    JiraErrorCodes.IntegrationPermissionRequired,
                    "Jira integration permission is required.");
            }

            if (request.Scope != JiraSyncScopes.Project ||
                request.ExpectedMappingVersion.HasValue)
            {
                return Failure(
                    400,
                    JiraErrorCodes.ValidationFailed,
                    "HR refresh must use project scope.");
            }
        }
        else if (actor.Role == AppRoles.Employee)
        {
            if (request.Scope != JiraSyncScopes.Employee)
            {
                return Failure(
                    403,
                    JiraErrorCodes.Forbidden,
                    "Employees may refresh only their own tasks.");
            }

            if (request.ExpectedMappingVersion is null ||
                request.ExpectedMappingVersion < 1)
            {
                return Failure(
                    400,
                    JiraErrorCodes.ValidationFailed,
                    "A valid mapping version is required.");
            }
        }
        else
        {
            return Failure(
                403,
                JiraErrorCodes.Forbidden,
                "Jira refresh access denied.");
        }

        _db.ChangeTracker.Clear();

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                IsolationLevel.Serializable,
                cancellationToken);

        var currentActor =
            await _authorization.AuthorizeTaskAccessAsync(
                actorUserId,
                cancellationToken);

        if (!currentActor.Allowed)
        {
            return Failure(
                currentActor.StatusCode,
                currentActor.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira refresh access denied.");
        }

        if (currentActor.Role != actor.Role ||
            currentActor.EmployeeId != actor.EmployeeId)
        {
            return Failure(
                403,
                JiraErrorCodes.Forbidden,
                "Jira refresh authorization changed.");
        }

        if (currentActor.Role == AppRoles.HRManager &&
            !currentActor.HasIntegrationPermission)
        {
            return Failure(
                403,
                JiraErrorCodes.IntegrationPermissionRequired,
                "Jira integration permission is required.");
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
                "Jira connection is not configured.");
        }

        if (connection.ConfigurationVersion !=
            request.ExpectedConfigurationVersion)
        {
            return Failure(
                409,
                JiraErrorCodes.ConfigurationChanged,
                "Jira connection configuration changed.");
        }

        if (!_configurationProvider.TryGetConfiguration(
                out var settings) ||
            settings is null)
        {
            return Failure(
                503,
                JiraErrorCodes.CredentialsUnavailable,
                "Jira credentials are unavailable.");
        }

        if (!Guid.TryParse(
                connection.CloudId,
                out var connectionCloudId) ||
            connectionCloudId != settings.CloudId ||
            !string.Equals(
                connection.SiteUrl.TrimEnd('/'),
                settings.SiteUri.AbsoluteUri.TrimEnd('/'),
                StringComparison.OrdinalIgnoreCase) ||
            !settings.IsProjectAuthorized(
                connection.ProjectKey))
        {
            return Failure(
                409,
                JiraErrorCodes.ConfigurationChanged,
                "Jira connection settings changed.");
        }

        JiraEmployeeMapping? mapping = null;

        if (currentActor.Role == AppRoles.Employee)
        {
            if (!_disclosurePolicy.IsApproved(connection))
            {
                return Failure(
                    403,
                    JiraErrorCodes.Forbidden,
                    "Employee Jira refresh is not enabled for this project.");
            }

            if (!currentActor.EmployeeId.HasValue)
            {
                return Failure(
                    403,
                    JiraErrorCodes.EmployeeInactive,
                    "An active employee profile is required.");
            }

            var employeeId =
                currentActor.EmployeeId.Value;

            mapping = await _db.JiraEmployeeMappings
                .AsNoTracking()
                .SingleOrDefaultAsync(
                    x =>
                        x.JiraConnectionId == connection.Id &&
                        x.EmployeeId == employeeId &&
                        x.IsActive,
                    cancellationToken);

            if (mapping is null)
            {
                return Failure(
                    409,
                    JiraErrorCodes.MappingRequired,
                    "A verified Jira mapping is required.");
            }

            if (mapping.MappingVersion !=
                request.ExpectedMappingVersion)
            {
                return Failure(
                    409,
                    JiraErrorCodes.MappingChanged,
                    "The Jira employee mapping changed.");
            }
        }

        Guid? mappingId = mapping?.Id;
        long? mappingVersion = mapping?.MappingVersion;

        var alreadyQueued = await _db.JiraSyncRuns
            .AsNoTracking()
            .AnyAsync(
                x =>
                    x.JiraConnectionId == connection.Id &&
                    x.ConfigurationVersion ==
                        connection.ConfigurationVersion &&
                    x.Scope == request.Scope &&
                    x.JiraEmployeeMappingId == mappingId &&
                    x.MappingVersion == mappingVersion &&
                    (x.Status == JiraSyncStatuses.Pending ||
                     x.Status == JiraSyncStatuses.Running),
                cancellationToken);

        if (alreadyQueued)
        {
            return Failure(
                409,
                JiraErrorCodes.SyncAlreadyRunning,
                "A refresh is already queued or running.");
        }

        var run = new JiraSyncRun
        {
            JiraConnectionId = connection.Id,
            ConfigurationVersion =
                connection.ConfigurationVersion,
            JiraEmployeeMappingId = mappingId,
            MappingVersion = mappingVersion,
            RequestedByUserId = actorUserId,
            RequestedByRole = currentActor.Role!,
            Scope = request.Scope,
            Status = JiraSyncStatuses.Pending,
            RequestedAtUtc = DateTime.UtcNow
        };

        _db.JiraSyncRuns.Add(run);

        _auditWriter.StageEvent(
            new AuditWriteRequest
            {
                ActorUserId = actorUserId,
                ActorRole = currentActor.Role!,
                Module = "Jira",
                Action = "JiraSyncRequested",
                EntityType = "JiraSyncRun",
                EntityId = run.Id,
                Outcome = "success"
            });

        await _db.SaveChangesAsync(
            cancellationToken);

        var response = ToDto(run);

        await transaction.CommitAsync(
            CancellationToken.None);

        return JiraServiceResult<JiraSyncRunDto>
            .Success(response, 202);
    }

    internal static JiraSyncRunDto ToDto(
        JiraSyncRun run)
    {
        return new JiraSyncRunDto(
            run.Id,
            run.Scope,
            run.Status,
            run.ConfigurationVersion,
            run.MappingVersion,
            run.RequestedAtUtc,
            run.StartedAtUtc,
            run.CompletedAtUtc,
            run.PagesFetched,
            run.IssuesFetched,
            run.ErrorCode);
    }

    private static JiraServiceResult<JiraSyncRunDto>
        Failure(
            int statusCode,
            string errorCode,
            string message)
    {
        return JiraServiceResult<JiraSyncRunDto>
            .Failure(
                statusCode,
                errorCode,
                message);
    }

    private static bool IsSqlConflict(
        Exception exception)
    {
        for (
            Exception? current = exception;
            current is not null;
            current = current.InnerException)
        {
            if (current is not SqlException sql)
            {
                continue;
            }

            foreach (SqlError error in sql.Errors)
            {
                if (error.Number is
                    1205 or 1222 or 2601 or 2627)
                {
                    return true;
                }
            }
        }

        return false;
    }
}
