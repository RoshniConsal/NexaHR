namespace NexaHR.Domain.Entities;

/// <summary>
/// API-113.
/// Retained evidence of a successful candidate-to-employee
/// activation and approved vacancy opening allocation.
/// </summary>
public sealed class EmployeeActivation
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid ApplicationId { get; set; }

    public Guid OfferVersionId { get; set; }

    public Guid WorkEmailVerificationId { get; set; }

    public Guid EmployeeId { get; set; }

    public Guid CandidateUserId { get; set; }

    public Guid VacancyId { get; set; }

    public Guid VacancyRevisionId { get; set; }

    public int AllocatedOpeningNumber { get; set; }

    public string IdempotencyKeyHash { get; set; } =
        string.Empty;

    public string RequestFingerprint { get; set; } =
        string.Empty;

    public Guid ActivatedByUserId { get; set; }

    public DateTime ActivatedAtUtc { get; set; } =
        DateTime.UtcNow;
}
