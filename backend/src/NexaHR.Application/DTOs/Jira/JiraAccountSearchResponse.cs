namespace NexaHR.Application.DTOs.Jira;

public sealed record JiraAccountSearchResponse(
    IReadOnlyList<JiraAccountDto> Accounts,
    int StartAt,
    bool HasMore);
