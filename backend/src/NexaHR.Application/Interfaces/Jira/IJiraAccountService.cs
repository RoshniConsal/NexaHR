using NexaHR.Application.DTOs.Jira;

namespace NexaHR.Application.Interfaces.Jira;

public interface IJiraAccountService
{
    Task<JiraServiceResult<JiraAccountSearchResponse>>
        SearchAccountsAsync(
            Guid actorUserId,
            string? query,
            string? accountId,
            int startAt = 0,
            CancellationToken cancellationToken = default);
}
