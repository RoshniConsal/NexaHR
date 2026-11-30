using NexaHR.Application.DTOs.Jira;

namespace NexaHR.Application.Interfaces.Jira;

public interface IJiraSyncService
{
    Task<JiraServiceResult<JiraSyncRunDto>>
        CreateSyncRunAsync(
            Guid actorUserId,
            CreateJiraSyncRunRequest request,
            CancellationToken cancellationToken = default);
}
