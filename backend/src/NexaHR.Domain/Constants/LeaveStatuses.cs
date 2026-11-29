namespace NexaHR.Domain.Constants;

public static class LeaveStatuses
{
    public const string Pending = "Pending";
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";
    public const string Cancelled = "Cancelled";

    public static bool IsValid(string? status)
    {
        return status is Pending
            or Approved
            or Rejected
            or Cancelled;
    }
}

public static class LeaveCancellationStatuses
{
    public const string Pending = "Pending";
    public const string Approved = "Approved";
    public const string Rejected = "Rejected";

    public static bool IsValid(string? status)
    {
        return status is Pending
            or Approved
            or Rejected;
    }
}

public static class LeaveLedgerEntryTypes
{
    public const string Opening = "Opening";
    public const string Adjustment = "Adjustment";
    public const string ApprovalDebit = "ApprovalDebit";
    public const string CancellationCredit = "CancellationCredit";
}
