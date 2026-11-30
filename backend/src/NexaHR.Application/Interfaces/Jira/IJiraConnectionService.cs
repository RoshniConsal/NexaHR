using NexaHR.Application.DTOs.Jira;

namespace NexaHR.Application.Interfaces.Jira;

public interface IJiraConnectionService
{
    // API-136: Read safe Jira connection metadata.
    Task<JiraServiceResult<JiraConnectionDto>>
        GetConnectionAsync(
            Guid actorUserId,
            CancellationToken cancellationToken = default);

    // API-137: Configure an authorized Jira connection.
    Task<JiraServiceResult<JiraConnectionDto>>
        UpdateConnectionAsync(
            Guid actorUserId,
            UpdateJiraConnectionRequest request,
            CancellationToken cancellationToken = default);
}
