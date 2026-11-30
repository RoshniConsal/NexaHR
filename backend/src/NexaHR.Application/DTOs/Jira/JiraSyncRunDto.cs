namespace NexaHR.Application.DTOs.Jira;

public sealed record JiraSyncRunDto(
    Guid RunId,
    string Scope,
    string Status,
    long ConfigurationVersion,
    long? MappingVersion,
    DateTime RequestedAtUtc,
    DateTime? StartedAtUtc,
    DateTime? CompletedAtUtc,
    int PagesFetched,
    int IssuesFetched,
    string? ErrorCode);
