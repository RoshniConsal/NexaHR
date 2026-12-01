namespace NexaHR.Domain.Entities;

public sealed class JiraSyncRun
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid JiraConnectionId { get; set; }

    public long ConfigurationVersion { get; set; }

    public Guid? JiraEmployeeMappingId { get; set; }

    public long? MappingVersion { get; set; }

    public Guid RequestedByUserId { get; set; }

    public string RequestedByRole { get; set; } = string.Empty;

    public string Scope { get; set; } = string.Empty;

    public string Status { get; set; } = "Pending";

    public DateTime RequestedAtUtc { get; set; } = DateTime.UtcNow;

    public DateTime? StartedAtUtc { get; set; }

    public DateTime? CompletedAtUtc { get; set; }

    public int PagesFetched { get; set; }

    public int IssuesFetched { get; set; }

    public string? ErrorCode { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
