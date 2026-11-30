namespace NexaHR.Domain.Entities;

public sealed class JiraCachedIssue
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid JiraConnectionId { get; set; }

    public long ConfigurationVersion { get; set; }

    public Guid JiraSyncRunId { get; set; }

    public string JiraIssueId { get; set; } = string.Empty;

    public string IssueKey { get; set; } = string.Empty;

    public string Summary { get; set; } = string.Empty;

    public string Status { get; set; } = string.Empty;

    public string? Priority { get; set; }

    public string ProjectId { get; set; } = string.Empty;

    public string ProjectKey { get; set; } = string.Empty;

    public string? AssigneeAccountId { get; set; }

    public DateOnly? DueDate { get; set; }

    public DateTime CachedAtUtc { get; set; } = DateTime.UtcNow;

    public byte[] RowVersion { get; set; } = [];
}
