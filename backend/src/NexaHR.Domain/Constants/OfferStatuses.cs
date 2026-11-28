namespace NexaHR.Domain.Constants;

public static class OfferStatuses
{
    public const string AwaitingResponse = "AwaitingResponse";
    public const string Accepted = "Accepted";
    public const string Declined = "Declined";
    public const string Expired = "Expired";
    public const string Withdrawn = "Withdrawn";
    public const string Superseded = "Superseded";
    public const string ApplicationWithdrawn = "ApplicationWithdrawn";

    public static bool IsValid(string? status)
    {
        return status is
            AwaitingResponse or
            Accepted or
            Declined or
            Expired or
            Withdrawn or
            Superseded or
            ApplicationWithdrawn;
    }
}

public static class OfferResponseDecisions
{
    public const string Accept = "Accept";
    public const string Decline = "Decline";

    public static bool IsValid(string? decision)
    {
        return decision is Accept or Decline;
    }
}

public static class OfferLifecycleActions
{
    public const string Issued = "Issued";
    public const string Accepted = "Accepted";
    public const string Declined = "Declined";
    public const string Expired = "Expired";
    public const string Withdrawn = "Withdrawn";
    public const string Superseded = "Superseded";

    public const string InvalidatedByApplicationWithdrawal =
        "InvalidatedByApplicationWithdrawal";
}
