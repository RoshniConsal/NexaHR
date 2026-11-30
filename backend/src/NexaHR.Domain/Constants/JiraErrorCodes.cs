namespace NexaHR.Domain.Constants;

public static class JiraErrorCodes
{
    public const string ConnectionNotConfigured =
        "JIRA_CONNECTION_NOT_CONFIGURED";

    public const string CredentialsUnavailable =
        "JIRA_CREDENTIALS_UNAVAILABLE";

    public const string IntegrationPermissionRequired =
        "JIRA_INTEGRATION_PERMISSION_REQUIRED";

    public const string AuthenticationFailed =
        "JIRA_AUTHENTICATION_FAILED";

    public const string Forbidden =
        "JIRA_FORBIDDEN";

    public const string ProjectNotFound =
        "JIRA_PROJECT_NOT_FOUND";

    public const string AccountNotFound =
        "JIRA_ACCOUNT_NOT_FOUND";

    public const string MappingRequired =
        "JIRA_MAPPING_REQUIRED";

    public const string MappingConflict =
        "JIRA_MAPPING_CONFLICT";

    public const string EmployeeInactive =
        "JIRA_EMPLOYEE_INACTIVE";

    public const string RateLimited =
        "JIRA_RATE_LIMITED";

    public const string Timeout =
        "JIRA_TIMEOUT";

    public const string Unavailable =
        "JIRA_UNAVAILABLE";

    public const string PaginationLimitExceeded =
        "JIRA_PAGINATION_LIMIT_EXCEEDED";

    public const string InvalidResponse =
        "JIRA_INVALID_RESPONSE";

    public const string ConfigurationChanged =
        "JIRA_CONFIGURATION_CHANGED";

    public const string MappingChanged =
        "JIRA_MAPPING_CHANGED";

    public const string SyncAlreadyRunning =
        "JIRA_SYNC_ALREADY_RUNNING";

    public const string SyncRunNotFound =
        "JIRA_SYNC_RUN_NOT_FOUND";

    public const string ConcurrencyConflict =
        "JIRA_CONCURRENCY_CONFLICT";

    public const string ValidationFailed =
        "JIRA_VALIDATION_FAILED";
}
