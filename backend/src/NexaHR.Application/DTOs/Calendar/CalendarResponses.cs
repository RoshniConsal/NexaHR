namespace NexaHR.Application.DTOs.Calendar;

public sealed class WorkCalendarResponse
{
    public Guid Id { get; set; }

    public int VersionNumber { get; set; }

    public DateOnly EffectiveFrom { get; set; }

    public IReadOnlyList<DayOfWeek> WorkingDays
        { get; set; } = [];

    public TimeOnly StandardStartTime { get; set; }

    public int GraceMinutes { get; set; }

    public string BusinessTimeZone { get; set; } = string.Empty;

    public string RowVersion { get; set; } = string.Empty;
}

public sealed class CalendarPolicyVersionResponse
{
    public Guid Id { get; set; }

    public int VersionNumber { get; set; }

    public DateOnly EffectiveFrom { get; set; }

    public IReadOnlyList<DayOfWeek> WorkingDays
        { get; set; } = [];

    public TimeOnly StandardStartTime { get; set; }

    public int GraceMinutes { get; set; }

    public string BusinessTimeZone { get; set; } = string.Empty;

    public string ChangeReason { get; set; } = string.Empty;

    public DateTime CreatedAtUtc { get; set; }

    public Guid? CreatedByUserId { get; set; }

    public string RowVersion { get; set; } = string.Empty;

    public bool IsCurrentlyEffective { get; set; }

    public IReadOnlyList<HolidayResponse> Holidays
        { get; set; } = [];
}

public sealed class HolidayResponse
{
    public Guid HolidayId { get; set; }

    public DateOnly HolidayDate { get; set; }

    public string Name { get; set; } = string.Empty;

    public Guid CalendarPolicyVersionId { get; set; }

    public int CalendarVersionNumber { get; set; }
}

public sealed class CalendarAffectedRequestResponse
{
    public Guid RequestId { get; set; }

    public Guid EmployeeId { get; set; }

    public string RequestType { get; set; } = string.Empty;

    public DateOnly StartDate { get; set; }

    public DateOnly EndDate { get; set; }

    public decimal? PreviousCalculatedDays { get; set; }

    public decimal? ProposedCalculatedDays { get; set; }

    public string ImpactReason { get; set; } = string.Empty;

    public bool RequiresRevalidation { get; set; }
}

public sealed class CalendarImpactPreviewResponse
{
    public DateOnly EffectiveFrom { get; set; }

    public int AffectedPendingRequestCount { get; set; }

    public IReadOnlyList<CalendarAffectedRequestResponse>
        AffectedPendingRequests { get; set; } = [];

    public IReadOnlyList<string> Warnings { get; set; } = [];
}

public sealed class CalendarChangeResponse
{
    public WorkCalendarResponse Calendar
        { get; set; } = new();

    public CalendarImpactPreviewResponse Impact
        { get; set; } = new();

    public HolidayResponse? Holiday { get; set; }
}
