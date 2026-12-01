namespace NexaHR.Domain.Constants;

public static class RetentionExecutionRules
{
    public const int MinimumBatchSize = 1;
    public const int MaximumBatchSize = 1000;

    public const string Candidate = "Candidate";
    public const string Employment = "Employment";
    public const string Audit = "Audit";

    public const string Delete = "Delete";
    public const string Anonymise = "Anonymise";

    public const string Pending = "Pending";
    public const string Running = "Running";
    public const string Completed = "Completed";
    public const string Failed = "Failed";
    public const string Blocked = "Blocked";

    public const string IntegrationPending =
        "retention_integration_pending";

    public const string EmploymentEvidenceRequired =
        "employment_termination_evidence_required";

    public const string AuditMappingRequired =
        "audit_retention_mapping_required";

    public static bool IsSupportedCategory(
        string? category)
    {
        return category is Candidate
            or Employment
            or Audit;
    }

    public static bool IsSupportedAction(
        string? action)
    {
        return action is Delete or Anonymise;
    }

    public static bool IsValidBatchSize(int size)
    {
        return size >= MinimumBatchSize &&
            size <= MaximumBatchSize;
    }

    public static bool IsValidSchedule(
        int days,
        string? action)
    {
        return days >= 1 &&
            days <= 36500 &&
            IsSupportedAction(action);
    }

    public static bool HasExplicitAuthorization(
        bool? confirmed,
        string? reason)
    {
        return confirmed == true &&
            !string.IsNullOrWhiteSpace(reason) &&
            reason.Trim().Length >= 3 &&
            reason.Length <= 1000;
    }

    public static bool IsValidPolicyVersion(
        int requestedVersion,
        int currentVersion)
    {
        return requestedVersion > 0 &&
            requestedVersion == currentVersion;
    }
}
