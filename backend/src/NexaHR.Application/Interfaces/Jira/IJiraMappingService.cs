using NexaHR.Application.DTOs.Jira;

namespace NexaHR.Application.Interfaces.Jira;

public interface IJiraMappingService
{
    Task<JiraServiceResult<JiraMappingListResponse>>
        GetMappingsAsync(
            Guid actorUserId,
            Guid? employeeId = null,
            int page = 1,
            int pageSize = 50,
            CancellationToken cancellationToken = default);

    Task<JiraServiceResult<JiraEmployeeMappingDto>>
        UpdateMappingAsync(
            Guid actorUserId,
            Guid employeeId,
            UpdateJiraMappingRequest request,
            CancellationToken cancellationToken = default);

    Task<JiraServiceResult<JiraMappingRemovalResponse>>
        RemoveMappingAsync(
            Guid actorUserId,
            Guid employeeId,
            long expectedConfigurationVersion,
            long expectedMappingVersion,
            CancellationToken cancellationToken = default);
}
