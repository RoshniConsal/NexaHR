namespace NexaHR.Application.DTOs.Jira;

public sealed record JiraConnectionDto(
    Guid? ConnectionId,
    bool IsConfigured,
    string? SiteUrl,
    string? ProjectId,
    string? ProjectKey,
    long? ConfigurationVersion,
    string ConnectionStatus,
    string? LastSyncStatus,
    DateTime? LastSuccessfulSyncAtUtc,
    DateTime? LastSyncCompletedAtUtc,
    string? LastSyncErrorCode,
    bool IsStale,
    bool CanManage);
