namespace NexaHR.Application.DTOs.Jira;

public sealed record JiraTaskDto(
    string IssueKey,
    string Summary,
    string Status,
    string? Priority,
    string ProjectKey,
    DateOnly? DueDate,
    string OpenInJiraUrl);

public sealed record JiraTasksResponse(
    IReadOnlyList<JiraTaskDto> Tasks,
    int Page,
    int PageSize,
    int TotalCount,
    string ConnectionStatus,
    bool IsMappingRequired,
    bool IsStale,
    DateTime? LastSuccessfulSyncAtUtc,
    JiraSyncRunDto? LatestSyncRun,
    JiraSyncRunDto? RequestedSyncRun,
    long? ConfigurationVersion = null,
    long? MappingVersion = null);
