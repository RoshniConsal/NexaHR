namespace NexaHR.Domain.Constants;

public static class OnboardingTaskStatuses
{
    public const string Pending = "Pending";

    public const string Completed = "Completed";

    public static bool IsValid(string? value)
        => value is Pending or Completed;
}

public static class OnboardingTaskTypes
{
    public const string ProfileCompletion =
        "ProfileCompletion";

    public const string PolicyAcknowledgement =
        "PolicyAcknowledgement";

    public const string EquipmentProvision =
        "EquipmentProvision";

    public const string TeamInduction =
        "TeamInduction";

    public const string ExternalAccountConfirmation =
        "ExternalAccountConfirmation";

    public static bool IsValid(string? value)
        => value is ProfileCompletion
            or PolicyAcknowledgement
            or EquipmentProvision
            or TeamInduction
            or ExternalAccountConfirmation;
}

public static class OnboardingTaskOwners
{
    public const string Employee = AppRoles.Employee;

    public const string HRManager = AppRoles.HRManager;

    public static bool IsValid(string? value)
        => value is Employee or HRManager;
}
