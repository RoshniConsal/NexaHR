namespace NexaHR.Application.DTOs.Jira;

public sealed record JiraAccountDto(
    string AccountId,
    string DisplayName,
    bool IsActive,
    string? AccountType);
