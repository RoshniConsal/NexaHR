using NexaHR.Domain.Constants;

namespace NexaHR.Domain.Entities;

public class OfferVersion
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid OfferId { get; set; }

    public int Version { get; set; }

    public Guid VacancyRevisionId { get; set; }

    public string Position { get; set; } = string.Empty;

    public string EmploymentType { get; set; } = string.Empty;

    public DateOnly ProposedJoiningDate { get; set; }

    public string Terms { get; set; } = string.Empty;

    public DateTime ResponseDeadlineUtc { get; set; }

    public Guid IssuedByUserId { get; set; }

    public DateTime IssuedAtUtc { get; set; }

    public string SelectionReason { get; set; } = string.Empty;

    public string? CandidateInterestConfirmation { get; set; }

    public string Status { get; set; } =
        OfferStatuses.AwaitingResponse;

    public DateTime? StatusChangedAtUtc { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
