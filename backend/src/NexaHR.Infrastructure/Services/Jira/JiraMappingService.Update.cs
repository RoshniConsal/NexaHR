using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Jira;

public sealed partial class JiraMappingService
{
    private static bool IsMappingSqlConflict(Exception exception)
    {
        for (Exception? current = exception;
             current is not null;
             current = current.InnerException)
        {
            if (current is SqlException sql)
            {
                if (sql.Number is 1205 or 1222 or 2601 or 2627)
                {
                    return true;
                }

                foreach (SqlError error in sql.Errors)
                {
                    if (error.Number is 1205 or 1222 or 2601 or 2627)
                    {
                        return true;
                    }
                }
            }
        }

        return false;
    }

    public async Task<JiraServiceResult<JiraEmployeeMappingDto>>
        UpdateMappingAsync(
            Guid actorUserId,
            Guid employeeId,
            UpdateJiraMappingRequest request,
            CancellationToken cancellationToken = default)
    {
        try
        {
            return await UpdateMappingCoreAsync(
                actorUserId,
                employeeId,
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

            return MappingConflict();
        }
        catch (Exception ex) when (IsMappingSqlConflict(ex))
        {
            _db.ChangeTracker.Clear();

            return MappingConflict();
        }
        catch (DbUpdateException)
        {
            _db.ChangeTracker.Clear();

            return Failure<JiraEmployeeMappingDto>(
                500,
                JiraErrorCodes.Unavailable,
                "Unable to save Jira employee mapping.");
        }
        catch (System.Data.Common.DbException)
        {
            _db.ChangeTracker.Clear();

            return Failure<JiraEmployeeMappingDto>(
                503,
                JiraErrorCodes.Unavailable,
                "Mapping operation unavailable. Refresh before retrying.");
        }
        catch (InvalidOperationException)
        {
            _db.ChangeTracker.Clear();

            return Failure<JiraEmployeeMappingDto>(
                500,
                JiraErrorCodes.Unavailable,
                "Unable to complete Jira employee mapping.");
        }
    }

    private async Task<JiraServiceResult<JiraEmployeeMappingDto>>
        UpdateMappingCoreAsync(
            Guid actorUserId,
            Guid employeeId,
            UpdateJiraMappingRequest request,
            CancellationToken cancellationToken)
    {
        var authorization =
            await _authorization.AuthorizeManagementAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.Allowed)
        {
            return Failure<JiraEmployeeMappingDto>(
                authorization.StatusCode,
                authorization.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira mapping management access denied.");
        }

        if (request is null ||
            employeeId == Guid.Empty ||
            request.ExpectedConfigurationVersion < 1 ||
            request.ExpectedMappingVersion < 0)
        {
            return InvalidMapping();
        }

        var accountId = request.JiraAccountId?.Trim();
        var method = request.VerificationMethod?.Trim();

        if (string.IsNullOrWhiteSpace(accountId) ||
            accountId.Length > 255 ||
            accountId.Any(c =>
                !char.IsAsciiLetterOrDigit(c) &&
                c != ':' &&
                c != '-' &&
                c != '_' &&
                c != '.'))
        {
            return InvalidMapping();
        }

        if (method != JiraVerificationMethods.AuthorizedLookup &&
            method != JiraVerificationMethods.ExternalVerification)
        {
            return InvalidMapping();
        }

        if (method == JiraVerificationMethods.ExternalVerification &&
            !request.ExternalVerificationConfirmed)
        {
            return InvalidMapping();
        }

        if (method == JiraVerificationMethods.AuthorizedLookup &&
            request.ExternalVerificationConfirmed)
        {
            return InvalidMapping();
        }

        var observedConnection = await _db.JiraConnections
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.IsActive,
                cancellationToken);

        if (observedConnection is null)
        {
            return Failure<JiraEmployeeMappingDto>(
                409,
                JiraErrorCodes.ConnectionNotConfigured,
                "Configure Jira before mapping employees.");
        }

        if (observedConnection.ConfigurationVersion !=
            request.ExpectedConfigurationVersion)
        {
            return MappingConflict();
        }

        if (!_configurationProvider.TryGetConfiguration(
                out var settings) ||
            settings is null)
        {
            return Failure<JiraEmployeeMappingDto>(
                503,
                JiraErrorCodes.CredentialsUnavailable,
                "Jira server configuration is unavailable.");
        }

        if (!string.Equals(
                observedConnection.CloudId,
                settings.CloudId.ToString("D"),
                StringComparison.OrdinalIgnoreCase) ||
            !string.Equals(
                observedConnection.SiteUrl,
                settings.SiteUri.AbsoluteUri,
                StringComparison.OrdinalIgnoreCase) ||
            !settings.IsProjectAuthorized(
                observedConnection.ProjectKey))
        {
            return Failure<JiraEmployeeMappingDto>(
                409,
                JiraErrorCodes.ConfigurationChanged,
                "Jira connection configuration changed.");
        }

        var observedEmployee = await _db.Employees
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.Id == employeeId,
                cancellationToken);

        if (observedEmployee is null)
        {
            return Failure<JiraEmployeeMappingDto>(
                404,
                JiraErrorCodes.ValidationFailed,
                "Employee not found.");
        }

        if (!observedEmployee.IsActive)
        {
            return Failure<JiraEmployeeMappingDto>(
                409,
                JiraErrorCodes.EmployeeInactive,
                "Inactive employees cannot be mapped.");
        }

        var observedMapping = await _db.JiraEmployeeMappings
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.JiraConnectionId ==
                         observedConnection.Id &&
                     x.EmployeeId == employeeId &&
                     x.IsActive,
                cancellationToken);

        var observedHistoricalVersion =
            await _db.JiraEmployeeMappings
                .AsNoTracking()
                .Where(x =>
                    x.JiraConnectionId == observedConnection.Id &&
                    x.EmployeeId == employeeId)
                .Select(x => (long?)x.MappingVersion)
                .MaxAsync(cancellationToken) ?? 0;

        if ((observedMapping?.MappingVersion ?? 0) !=
            request.ExpectedMappingVersion)
        {
            return MappingConflict();
        }

        // Verify the exact account against the authorized Jira site.
        // External verification also requires explicit HR confirmation.
        var accountResult = await _jiraClient.GetAccountAsync(
            accountId,
            cancellationToken);

        if (!accountResult.IsSuccess ||
            accountResult.Value is null)
        {
            var code = accountResult.ErrorCode ??
                JiraErrorCodes.Unavailable;

            var status = code switch
            {
                JiraErrorCodes.AccountNotFound => 404,
                JiraErrorCodes.Forbidden => 403,
                JiraErrorCodes.RateLimited => 429,
                JiraErrorCodes.Timeout => 504,
                JiraErrorCodes.InvalidResponse => 502,
                JiraErrorCodes.ValidationFailed => 400,
                _ => 503
            };

            return Failure<JiraEmployeeMappingDto>(
                status,
                code,
                "Unable to verify Jira account.");
        }

        var account = accountResult.Value;

        if (!string.Equals(
                account.AccountId,
                accountId,
                StringComparison.Ordinal))
        {
            return Failure<JiraEmployeeMappingDto>(
                502,
                JiraErrorCodes.InvalidResponse,
                "Jira returned an unexpected account.");
        }

        if (!account.IsActive)
        {
            return Failure<JiraEmployeeMappingDto>(
                409,
                JiraErrorCodes.ValidationFailed,
                "Inactive Jira accounts cannot be mapped.");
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
            return Failure<JiraEmployeeMappingDto>(
                authorization.StatusCode,
                authorization.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira mapping management access denied.");
        }

        var connection = await _db.JiraConnections
            .SingleOrDefaultAsync(
                x => x.IsActive,
                cancellationToken);

        if (connection is null ||
            connection.Id != observedConnection.Id ||
            connection.ConfigurationVersion !=
                request.ExpectedConfigurationVersion)
        {
            return MappingConflict();
        }

        if (!_configurationProvider.TryGetConfiguration(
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
            return Failure<JiraEmployeeMappingDto>(
                409,
                JiraErrorCodes.ConfigurationChanged,
                "Jira configuration changed. Refresh and retry.");
        }

        var employee = await _db.Employees
            .SingleOrDefaultAsync(
                x => x.Id == employeeId,
                cancellationToken);

        if (employee is null || !employee.IsActive)
        {
            return Failure<JiraEmployeeMappingDto>(
                409,
                JiraErrorCodes.EmployeeInactive,
                "Employee is no longer available for mapping.");
        }

        var mapping = await _db.JiraEmployeeMappings
            .SingleOrDefaultAsync(
                x => x.JiraConnectionId == connection.Id &&
                     x.EmployeeId == employeeId &&
                     x.IsActive,
                cancellationToken);

        // Recheck historical versions inside the serializable
        // transaction, including inactive mapping records.
        var currentHistoricalVersion =
            await _db.JiraEmployeeMappings
                .AsNoTracking()
                .Where(x =>
                    x.JiraConnectionId == connection.Id &&
                    x.EmployeeId == employeeId)
                .Select(x => (long?)x.MappingVersion)
                .MaxAsync(cancellationToken) ?? 0;

        if ((mapping?.MappingVersion ?? 0) !=
                request.ExpectedMappingVersion ||
            mapping?.Id != observedMapping?.Id ||
            currentHistoricalVersion != observedHistoricalVersion)
        {
            return MappingConflict();
        }

        var accountAlreadyMapped =
            await _db.JiraEmployeeMappings.AnyAsync(
                x => x.JiraConnectionId == connection.Id &&
                     x.IsActive &&
                     x.EmployeeId != employeeId &&
                     x.JiraAccountId == accountId,
                cancellationToken);

        if (accountAlreadyMapped)
        {
            return Failure<JiraEmployeeMappingDto>(
                409,
                JiraErrorCodes.MappingConflict,
                "Jira account is already mapped to another employee.");
        }

        if (mapping is not null &&
            string.Equals(
                mapping.JiraAccountId,
                accountId,
                StringComparison.Ordinal) &&
            mapping.VerificationMethod == method)
        {
            var existing = ToDto(
                mapping,
                employee,
                connection.ConfigurationVersion);

            await transaction.CommitAsync(
                cancellationToken);

            return JiraServiceResult<JiraEmployeeMappingDto>
                .Success(existing);
        }

        var now = DateTime.UtcNow;
        var creating = mapping is null;

        if (mapping is null)
        {
            if (currentHistoricalVersion == long.MaxValue)
            {
                return MappingConflict();
            }

            mapping = new JiraEmployeeMapping
            {
                JiraConnectionId = connection.Id,
                EmployeeId = employeeId,
                JiraAccountId = accountId,
                VerificationMethod = method,
                VerifiedByUserId = actorUserId,
                VerifiedAtUtc = now,
                MappingVersion = currentHistoricalVersion + 1,
                IsActive = true,
                CreatedAtUtc = now,
                CreatedByUserId = actorUserId
            };

            _db.JiraEmployeeMappings.Add(mapping);
        }
        else
        {
            if (mapping.MappingVersion == long.MaxValue)
            {
                return MappingConflict();
            }

            await SupersedeMappingRunsAsync(
                mapping.Id,
                now,
                cancellationToken);

            mapping.JiraAccountId = accountId;
            mapping.VerificationMethod = method;
            mapping.VerifiedByUserId = actorUserId;
            mapping.VerifiedAtUtc = now;
            mapping.MappingVersion++;
            mapping.UpdatedAtUtc = now;
            mapping.UpdatedByUserId = actorUserId;
        }

        _auditWriter.StageEvent(new AuditWriteRequest
        {
            ActorUserId = actorUserId,
            ActorRole = AppRoles.HRManager,
            Module = "Jira",
            Action = creating
                ? "JiraMappingCreated"
                : "JiraMappingUpdated",
            EntityType = "JiraEmployeeMapping",
            EntityId = mapping.Id,
            Outcome = "success"
        });

        await _db.SaveChangesAsync(cancellationToken);

        var response = ToDto(
            mapping,
            employee,
            connection.ConfigurationVersion);

        await transaction.CommitAsync(
            CancellationToken.None);

        return JiraServiceResult<JiraEmployeeMappingDto>
            .Success(response);
    }

    private async Task SupersedeMappingRunsAsync(
        Guid mappingId,
        DateTime now,
        CancellationToken cancellationToken)
    {
        var runs = await _db.JiraSyncRuns
            .Where(x =>
                x.JiraEmployeeMappingId == mappingId &&
                (x.Status == JiraSyncStatuses.Pending ||
                 x.Status == JiraSyncStatuses.Running))
            .ToListAsync(cancellationToken);

        foreach (var run in runs)
        {
            run.Status = JiraSyncStatuses.Superseded;
            run.CompletedAtUtc = now;
            run.ErrorCode = JiraErrorCodes.MappingChanged;
        }
    }

    private static JiraServiceResult<JiraEmployeeMappingDto>
        InvalidMapping()
    {
        return Failure<JiraEmployeeMappingDto>(
            400,
            JiraErrorCodes.ValidationFailed,
            "Invalid Jira employee mapping request.");
    }

    private static JiraServiceResult<JiraEmployeeMappingDto>
        MappingConflict()
    {
        return Failure<JiraEmployeeMappingDto>(
            409,
            JiraErrorCodes.MappingConflict,
            "Mapping or configuration changed. Refresh and retry.");
    }
}
