using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Jira;

public sealed partial class JiraMappingService
    : IJiraMappingService
{
    public async Task<
        JiraServiceResult<JiraMappingRemovalResponse>>
        RemoveMappingAsync(
            Guid actorUserId,
            Guid employeeId,
            long expectedConfigurationVersion,
            long expectedMappingVersion,
            CancellationToken cancellationToken = default)
    {
        try
        {
            return await RemoveMappingCoreAsync(
                actorUserId,
                employeeId,
                expectedConfigurationVersion,
                expectedMappingVersion,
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

            return RemovalConflict();
        }
        catch (Exception ex) when (IsMappingSqlConflict(ex))
        {
            _db.ChangeTracker.Clear();

            return RemovalConflict();
        }
        catch (DbUpdateException)
        {
            _db.ChangeTracker.Clear();

            return Failure<JiraMappingRemovalResponse>(
                500,
                JiraErrorCodes.Unavailable,
                "Unable to remove Jira employee mapping.");
        }
        catch (System.Data.Common.DbException)
        {
            _db.ChangeTracker.Clear();

            return Failure<JiraMappingRemovalResponse>(
                503,
                JiraErrorCodes.Unavailable,
                "Mapping removal unavailable. Refresh before retrying.");
        }
        catch (InvalidOperationException)
        {
            _db.ChangeTracker.Clear();

            return Failure<JiraMappingRemovalResponse>(
                500,
                JiraErrorCodes.Unavailable,
                "Unable to complete Jira mapping removal.");
        }
    }

    private async Task<
        JiraServiceResult<JiraMappingRemovalResponse>>
        RemoveMappingCoreAsync(
            Guid actorUserId,
            Guid employeeId,
            long expectedConfigurationVersion,
            long expectedMappingVersion,
            CancellationToken cancellationToken)
    {
        var authorization =
            await _authorization.AuthorizeManagementAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.Allowed)
        {
            return Failure<JiraMappingRemovalResponse>(
                authorization.StatusCode,
                authorization.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira mapping management access denied.");
        }

        if (employeeId == Guid.Empty ||
            expectedConfigurationVersion < 1 ||
            expectedMappingVersion < 1)
        {
            return Failure<JiraMappingRemovalResponse>(
                400,
                JiraErrorCodes.ValidationFailed,
                "Invalid Jira mapping removal request.");
        }

        _db.ChangeTracker.Clear();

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
            return Failure<JiraMappingRemovalResponse>(
                authorization.StatusCode,
                authorization.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira mapping management access denied.");
        }

        var connection = await _db.JiraConnections
            .SingleOrDefaultAsync(
                x => x.IsActive,
                cancellationToken);

        if (connection is null)
        {
            return Failure<JiraMappingRemovalResponse>(
                409,
                JiraErrorCodes.ConnectionNotConfigured,
                "Jira connection is not configured.");
        }

        if (connection.ConfigurationVersion !=
            expectedConfigurationVersion)
        {
            return RemovalConflict();
        }

        var mapping = await _db.JiraEmployeeMappings
            .SingleOrDefaultAsync(
                x => x.JiraConnectionId == connection.Id &&
                     x.EmployeeId == employeeId &&
                     x.IsActive,
                cancellationToken);

        if (mapping is null)
        {
            return Failure<JiraMappingRemovalResponse>(
                404,
                JiraErrorCodes.MappingRequired,
                "Active Jira employee mapping not found.");
        }

        if (mapping.MappingVersion !=
                expectedMappingVersion ||
            mapping.MappingVersion == long.MaxValue)
        {
            return RemovalConflict();
        }

        var now = DateTime.UtcNow;

        // Invalidate pending and running employee syncs.
        await SupersedeMappingRunsAsync(
            mapping.Id,
            now,
            cancellationToken);

        // Retain historical verification and audit evidence.
        mapping.IsActive = false;
        mapping.MappingVersion++;
        mapping.UpdatedAtUtc = now;
        mapping.UpdatedByUserId = actorUserId;

        _auditWriter.StageEvent(new AuditWriteRequest
        {
            ActorUserId = actorUserId,
            ActorRole = AppRoles.HRManager,
            Module = "Jira",
            Action = "JiraMappingRemoved",
            EntityType = "JiraEmployeeMapping",
            EntityId = mapping.Id,
            Outcome = "success"
        });

        await _db.SaveChangesAsync(cancellationToken);

        var response = new JiraMappingRemovalResponse(
            mapping.Id,
            mapping.EmployeeId,
            mapping.MappingVersion,
            mapping.IsActive,
            now);

        await transaction.CommitAsync(
            CancellationToken.None);

        return JiraServiceResult<JiraMappingRemovalResponse>
            .Success(response);
    }

    private static
        JiraServiceResult<JiraMappingRemovalResponse>
        RemovalConflict()
    {
        return Failure<JiraMappingRemovalResponse>(
            409,
            JiraErrorCodes.MappingConflict,
            "Mapping or configuration changed. Refresh and retry.");
    }
}
