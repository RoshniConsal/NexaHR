using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Interviews;

public sealed class InterviewListQuery
{
    public Guid? ApplicationId { get; set; }

    public Guid? VacancyId { get; set; }

    [StringLength(30)]
    public string? Status { get; set; }

    public DateTimeOffset? FromUtc { get; set; }

    public DateTimeOffset? ToUtc { get; set; }

    [Range(1, int.MaxValue)]
    public int Page { get; set; } = 1;

    [Range(1, 100)]
    public int PageSize { get; set; } = 20;
}

public class InterviewScheduleRequest
{
    [Required, StringLength(200)]
    public string Label { get; set; } = string.Empty;

    [Required]
    public DateTimeOffset? StartsAtUtc { get; set; }

    [Required]
    public DateTimeOffset? EndsAtUtc { get; set; }

    [Required, StringLength(30)]
    public string Mode { get; set; } = string.Empty;

    [Required, StringLength(2000)]
    public string Location { get; set; } = string.Empty;

    [StringLength(1000)]
    public string? Interviewers { get; set; }
}

public sealed class ScheduleInterviewRequest
    : InterviewScheduleRequest
{
    [Range(1, int.MaxValue)]
    public int RoundNumber { get; set; }

    [Required, StringLength(100)]
    public string ApplicationRowVersion { get; set; } =
        string.Empty;
}

public sealed class RescheduleInterviewRequest
    : InterviewScheduleRequest
{
    [Required, StringLength(1000)]
    public string Reason { get; set; } = string.Empty;

    [Required, StringLength(100)]
    public string RowVersion { get; set; } = string.Empty;
}

public sealed class CancelInterviewRequest
{
    [Required, StringLength(1000)]
    public string Reason { get; set; } = string.Empty;

    [Required, StringLength(100)]
    public string RowVersion { get; set; } = string.Empty;
}

public sealed class InterviewRatingRequest
{
    public Guid VacancyCriterionId { get; set; }

    [Range(1, 5)]
    public int Rating { get; set; }

    [Required, StringLength(2000)]
    public string EvidenceComment { get; set; } =
        string.Empty;
}

public sealed class SaveInterviewFeedbackRequest
{
    [Required, StringLength(30)]
    public string Recommendation { get; set; } =
        string.Empty;

    [Required, StringLength(5000)]
    public string Summary { get; set; } = string.Empty;

    [Required, MinLength(1), MaxLength(100)]
    public List<InterviewRatingRequest> Ratings { get; set; } =
        [];

    [Required, StringLength(100)]
    public string RowVersion { get; set; } = string.Empty;
}

public sealed class CompleteInterviewRequest
{
    [Range(1, int.MaxValue)]
    public int FeedbackVersion { get; set; }

    [Required, StringLength(100)]
    public string RowVersion { get; set; } = string.Empty;
}
