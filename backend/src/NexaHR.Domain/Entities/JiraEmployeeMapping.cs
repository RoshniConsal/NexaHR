namespace NexaHR.Domain.Entities;

public sealed class JiraEmployeeMapping
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid JiraConnectionId { get; set; }

    public Guid EmployeeId { get; set; }

    public string JiraAccountId { get; set; } = string.Empty;

    public string VerificationMethod { get; set; } = string.Empty;

    public Guid VerifiedByUserId { get; set; }

    public DateTime VerifiedAtUtc { get; set; }

    public long MappingVersion { get; set; } = 1;

    public bool IsActive { get; set; } = true;

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public Guid CreatedByUserId { get; set; }

    public DateTime? UpdatedAtUtc { get; set; }

    public Guid? UpdatedByUserId { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
