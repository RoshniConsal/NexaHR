using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Jira;

public sealed partial class JiraMappingService
{
    private readonly NexaHRDbContext _db;
    private readonly JiraAuthorization _authorization;
    private readonly JiraClientConfigurationProvider
        _configurationProvider;
    private readonly IJiraClient _jiraClient;
    private readonly IAuditWriter _auditWriter;

    public JiraMappingService(
        NexaHRDbContext db,
        JiraAuthorization authorization,
        JiraClientConfigurationProvider configurationProvider,
        IJiraClient jiraClient,
        IAuditWriter auditWriter)
    {
        _db = db;
        _authorization = authorization;
        _configurationProvider = configurationProvider;
        _jiraClient = jiraClient;
        _auditWriter = auditWriter;
    }

    public async Task<
        JiraServiceResult<JiraMappingListResponse>>
        GetMappingsAsync(
            Guid actorUserId,
            Guid? employeeId = null,
            int page = 1,
            int pageSize = 50,
            CancellationToken cancellationToken = default)
    {
        try
        {
            return await GetMappingsCoreAsync(
                actorUserId,
                employeeId,
                page,
                pageSize,
                cancellationToken);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (System.Data.Common.DbException)
        {
            return Failure<JiraMappingListResponse>(
                503,
                JiraErrorCodes.Unavailable,
                "Jira employee mappings are unavailable.");
        }
        catch (InvalidOperationException)
        {
            return Failure<JiraMappingListResponse>(
                500,
                JiraErrorCodes.Unavailable,
                "Unable to retrieve Jira employee mappings.");
        }
    }

    private async Task<
        JiraServiceResult<JiraMappingListResponse>>
        GetMappingsCoreAsync(
            Guid actorUserId,
            Guid? employeeId,
            int page,
            int pageSize,
            CancellationToken cancellationToken)
    {
        var authorization =
            await _authorization.AuthorizeConnectionReadAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.Allowed)
        {
            return Failure<JiraMappingListResponse>(
                authorization.StatusCode,
                authorization.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira employee mapping access denied.");
        }

        if (employeeId == Guid.Empty ||
            page < 1 ||
            page > 10000 ||
            pageSize < 1 ||
            pageSize > 100)
        {
            return Failure<JiraMappingListResponse>(
                400,
                JiraErrorCodes.ValidationFailed,
                "Invalid mapping filter or pagination.");
        }

        await using var transaction =
            await _db.Database.BeginTransactionAsync(
                System.Data.IsolationLevel.Serializable,
                cancellationToken);

        var connection = await _db.JiraConnections
            .AsNoTracking()
            .SingleOrDefaultAsync(
                x => x.IsActive,
                cancellationToken);

        if (connection is null)
        {
            return Failure<JiraMappingListResponse>(
                409,
                JiraErrorCodes.ConnectionNotConfigured,
                "Configure Jira before retrieving mappings.");
        }

        var query =
            from mapping in _db.JiraEmployeeMappings
                .AsNoTracking()
            join employee in _db.Employees
                .AsNoTracking()
                on mapping.EmployeeId equals employee.Id
            where mapping.JiraConnectionId ==
                connection.Id &&
                mapping.IsActive
            select new
            {
                Mapping = mapping,
                Employee = employee
            };

        if (employeeId.HasValue)
        {
            query = query.Where(
                x => x.Employee.Id == employeeId.Value);
        }

        var totalCount = await query.CountAsync(
            cancellationToken);

        var mappings = await query
            .OrderBy(x => x.Employee.EmployeeNumber)
            .ThenBy(x => x.Mapping.Id)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(x => new JiraEmployeeMappingDto(
                x.Mapping.Id,
                x.Employee.Id,
                x.Employee.EmployeeNumber,
                x.Employee.IsActive,
                x.Mapping.JiraAccountId,
                x.Mapping.VerificationMethod,
                x.Mapping.VerifiedByUserId,
                x.Mapping.VerifiedAtUtc,
                x.Mapping.MappingVersion,
                connection.ConfigurationVersion,
                x.Mapping.IsActive))
            .ToListAsync(cancellationToken);

        _db.ChangeTracker.Clear();

        authorization =
            await _authorization.AuthorizeConnectionReadAsync(
                actorUserId,
                cancellationToken);

        if (!authorization.Allowed)
        {
            return Failure<JiraMappingListResponse>(
                authorization.StatusCode,
                authorization.ErrorCode ??
                    JiraErrorCodes.Forbidden,
                "Jira employee mapping access denied.");
        }

        await transaction.CommitAsync(cancellationToken);

        return JiraServiceResult<JiraMappingListResponse>
            .Success(
                new JiraMappingListResponse(
                    mappings,
                    page,
                    pageSize,
                    totalCount));
    }

    private static JiraEmployeeMappingDto ToDto(
        JiraEmployeeMapping mapping,
        Employee employee,
        long configurationVersion)
    {
        return new JiraEmployeeMappingDto(
            mapping.Id,
            employee.Id,
            employee.EmployeeNumber,
            employee.IsActive,
            mapping.JiraAccountId,
            mapping.VerificationMethod,
            mapping.VerifiedByUserId,
            mapping.VerifiedAtUtc,
            mapping.MappingVersion,
            configurationVersion,
            mapping.IsActive);
    }

    private static JiraServiceResult<T> Failure<T>(
        int statusCode,
        string errorCode,
        string message)
        where T : class
    {
        return JiraServiceResult<T>.Failure(
            statusCode,
            errorCode,
            message);
    }
}
