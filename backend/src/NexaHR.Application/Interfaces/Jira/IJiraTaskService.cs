using NexaHR.Application.DTOs.Jira;

namespace NexaHR.Application.Interfaces.Jira;

public interface IJiraTaskService
{
    Task<JiraServiceResult<JiraTasksResponse>>
        GetTasksAsync(
            Guid actorUserId,
            int page = 1,
            int pageSize = 50,
            Guid? runId = null,
            CancellationToken cancellationToken = default);
}
