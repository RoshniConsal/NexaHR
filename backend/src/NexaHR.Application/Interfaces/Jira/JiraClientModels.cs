namespace NexaHR.Application.Interfaces.Jira;

public sealed record JiraProjectInfo(
    string Id,
    string Key,
    string Name);

public sealed record JiraAccountInfo(
    string AccountId,
    string DisplayName,
    bool IsActive,
    string? AccountType);

public sealed record JiraAccountPage(
    IReadOnlyList<JiraAccountInfo> Accounts,
    int StartAt,
    bool HasMore);

public sealed record JiraIssueInfo(
    string Id,
    string Key,
    string Summary,
    string Status,
    string? Priority,
    string ProjectId,
    string ProjectKey,
    string? AssigneeAccountId,
    DateOnly? DueDate);

public sealed record JiraIssuePage(
    IReadOnlyList<JiraIssueInfo> Issues,
    string? NextPageToken,
    bool IsLast);

public sealed record JiraIssueSearchRequest(
    string ProjectKey,
    string? AssigneeAccountId,
    string? NextPageToken);
