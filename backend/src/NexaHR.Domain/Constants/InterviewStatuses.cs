namespace NexaHR.Domain.Constants;

public static class InterviewStatuses
{
    public const string Scheduled = "Scheduled";
    public const string Completed = "Completed";
    public const string Cancelled = "Cancelled";
}

public static class InterviewModes
{
    public const string Online = "Online";
    public const string Onsite = "Onsite";

    public static bool IsValid(string? value) =>
        value is Online or Onsite;
}

public static class InterviewScheduleActions
{
    public const string Scheduled = "Scheduled";
    public const string Rescheduled = "Rescheduled";
    public const string Cancelled = "Cancelled";
}

public static class InterviewRecommendations
{
    public const string Proceed = "Proceed";
    public const string Hold = "Hold";
    public const string Reject = "Reject";

    public static bool IsValid(string? value) =>
        value is Proceed or Hold or Reject;
}
