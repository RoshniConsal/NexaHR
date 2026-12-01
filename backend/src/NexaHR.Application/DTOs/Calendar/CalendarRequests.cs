using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Calendar;

public sealed class UpdateWorkCalendarRequest
{
    [Required]
    public DateOnly? EffectiveFrom { get; set; }

    [Required]
    [MinLength(1)]
    [MaxLength(7)]
    public List<DayOfWeek>? WorkingDays { get; set; }

    [Required]
    public TimeOnly? StandardStartTime { get; set; }

    [Required]
    [Range(0, 1439)]
    public int? GraceMinutes { get; set; }

    [Required]
    [StringLength(500)]
    public string ChangeReason { get; set; } = string.Empty;

    [Required]
    public string RowVersion { get; set; } = string.Empty;
}

public sealed class CalendarImpactPreviewRequest
{
    [Required]
    public DateOnly? EffectiveFrom { get; set; }

    [MinLength(1)]
    [MaxLength(7)]
    public List<DayOfWeek>? WorkingDays { get; set; }

    public TimeOnly? StandardStartTime { get; set; }

    [Range(0, 1439)]
    public int? GraceMinutes { get; set; }

    public List<HolidayImpactChangeRequest>? HolidayChanges
        { get; set; }
}

public sealed class HolidayImpactChangeRequest
{
    [Required]
    public string Operation { get; set; } = string.Empty;

    public Guid? HolidayId { get; set; }

    public DateOnly? HolidayDate { get; set; }

    [StringLength(200)]
    public string? Name { get; set; }
}

public sealed class CreateHolidayRequest
{
    [Required]
    public DateOnly? HolidayDate { get; set; }

    [Required]
    [StringLength(200)]
    public string Name { get; set; } = string.Empty;

    [Required]
    public DateOnly? EffectiveFrom { get; set; }

    [Required]
    [StringLength(500)]
    public string ChangeReason { get; set; } = string.Empty;

    [Required]
    public string RowVersion { get; set; } = string.Empty;
}

public sealed class UpdateHolidayRequest
{
    public DateOnly? HolidayDate { get; set; }

    [StringLength(200)]
    public string? Name { get; set; }

    [Required]
    public DateOnly? EffectiveFrom { get; set; }

    [Required]
    [StringLength(500)]
    public string ChangeReason { get; set; } = string.Empty;

    [Required]
    public string RowVersion { get; set; } = string.Empty;
}

public sealed class DeleteHolidayRequest
{
    [Required]
    public DateOnly? EffectiveFrom { get; set; }

    [Required]
    [StringLength(500)]
    public string ChangeReason { get; set; } = string.Empty;

    [Required]
    public string RowVersion { get; set; } = string.Empty;
}
