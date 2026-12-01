using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Offers;

public sealed class OfferListQuery
{
    public Guid? ApplicationId { get; set; }

    public Guid? VacancyId { get; set; }

    [StringLength(40)]
    public string? Status { get; set; }

    [Range(1, int.MaxValue)]
    public int Page { get; set; } = 1;

    [Range(1, 100)]
    public int PageSize { get; set; } = 20;
}

public sealed class IssueOfferRequest
{
    [Required]
    public DateOnly? ProposedJoiningDate { get; set; }

    [Required]
    [StringLength(20000)]
    public string Terms { get; set; } = string.Empty;

    public DateTimeOffset? ResponseDeadlineUtc { get; set; }

    public DateOnly? ResponseDeadlineDate { get; set; }

    [Required]
    [StringLength(2000)]
    public string SelectionReason { get; set; } = string.Empty;

    [StringLength(2000)]
    public string? CandidateInterestConfirmation { get; set; }

    [Required]
    [StringLength(100)]
    public string ApplicationRowVersion { get; set; } =
        string.Empty;

    [StringLength(100)]
    public string? OfferRowVersion { get; set; }
}

public sealed class RespondToOfferRequest
{
    [Range(1, int.MaxValue)]
    public int Version { get; set; }

    [Required]
    [StringLength(20)]
    public string Decision { get; set; } = string.Empty;

    public bool AcknowledgedTerms { get; set; }

    [Required]
    [StringLength(100)]
    public string RowVersion { get; set; } = string.Empty;
}

public sealed class WithdrawOfferRequest
{
    [Range(1, int.MaxValue)]
    public int Version { get; set; }

    [Required]
    [StringLength(2000)]
    public string Reason { get; set; } = string.Empty;

    [Required]
    [StringLength(100)]
    public string RowVersion { get; set; } = string.Empty;
}

public sealed class OfferVersionQuery
{
    [Range(1, int.MaxValue)]
    public int? Version { get; set; }
}
