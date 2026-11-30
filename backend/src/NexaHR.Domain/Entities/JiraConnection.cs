namespace NexaHR.Domain.Entities;

public sealed class JiraConnection
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public string CloudId { get; set; } = string.Empty;

    public string SiteUrl { get; set; } = string.Empty;

    public string ProjectId { get; set; } = string.Empty;

    public string ProjectKey { get; set; } = string.Empty;

    public bool IsActive { get; set; } = true;

    public long ConfigurationVersion { get; set; } = 1;

    public DateTime? LastSuccessfulSyncAtUtc { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public Guid CreatedByUserId { get; set; }

    public DateTime? UpdatedAtUtc { get; set; }

    public Guid? UpdatedByUserId { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
