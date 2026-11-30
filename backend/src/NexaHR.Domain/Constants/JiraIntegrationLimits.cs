namespace NexaHR.Domain.Constants;

public static class JiraIntegrationLimits
{
    public const int PageSize = 100;

    public const int MaximumPages = 20;

    public const int MaximumIssues =
        PageSize * MaximumPages;

    public const int MaximumRetryAttempts = 3;

    public const int RequestTimeoutSeconds = 30;

    public const int MaximumRetryDelaySeconds = 30;

    public const int StaleAfterMinutes = 60;

    public const int MaximumSyncDurationSeconds = 300;

    public const int AccountSearchPageSize = 50;
}
