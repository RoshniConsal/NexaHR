namespace NexaHR.Domain.Entities;

public sealed class CalendarHoliday
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid HolidayId { get; set; } =
        Guid.NewGuid();

    public Guid CalendarPolicyVersionId { get; set; }

    public CalendarPolicyVersion CalendarPolicyVersion
        { get; set; } = null!;

    public DateOnly HolidayDate { get; set; }

    public string Name { get; set; } = string.Empty;
}
