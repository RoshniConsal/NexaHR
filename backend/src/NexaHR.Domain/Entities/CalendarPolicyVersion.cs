using NexaHR.Domain.Constants;

namespace NexaHR.Domain.Entities;

public sealed class CalendarPolicyVersion
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public int VersionNumber { get; set; }

    public DateOnly EffectiveFrom { get; set; }

    public int WorkingDaysMask { get; set; } =
        CalendarDefaults.WorkingDaysMask;

    public TimeOnly StandardStartTime { get; set; } =
        CalendarDefaults.StandardStartTime;

    public int GraceMinutes { get; set; } =
        CalendarDefaults.GraceMinutes;

    public string BusinessTimeZone { get; set; } =
        CalendarDefaults.BusinessTimeZone;

    public string ChangeReason { get; set; } =
        string.Empty;

    public DateTime CreatedAtUtc { get; set; } =
        DateTime.UtcNow;

    public Guid? CreatedByUserId { get; set; }

    public byte[] RowVersion { get; set; } = [];

    public ICollection<CalendarHoliday> Holidays
        { get; set; } = new List<CalendarHoliday>();
}
