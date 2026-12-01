using System.Text.Json;
using System.Text.Json.Serialization;
using NexaHR.Domain.Entities;
using NexaHR.Domain.Rules.Calendar;

namespace NexaHR.Domain.Rules.Leave;

public sealed record LeaveCalculationDay(
    [property: JsonRequired]
    DateOnly Date,

    [property: JsonRequired]
    Guid CalendarPolicyVersionId,

    [property: JsonRequired]
    bool IsWorkingDay);

public sealed record LeaveCalculationDetails(
    [property: JsonRequired]
    int SchemaVersion,

    [property: JsonRequired]
    IReadOnlyList<LeaveCalculationDay> Days);

public static class LeaveCalculationDetailsCodec
{
    public const int CurrentSchemaVersion = 1;

    private static readonly JsonSerializerOptions JsonOptions =
        new(JsonSerializerDefaults.Web)
        {
            PropertyNameCaseInsensitive = false,
            UnmappedMemberHandling =
                JsonUnmappedMemberHandling.Disallow
        };

    public static LeaveCalculationDetails Create(
        IEnumerable<CalendarPolicyVersion> policies,
        DateOnly startDate,
        DateOnly endDate)
    {
        ArgumentNullException.ThrowIfNull(policies);

        ValidateDateRange(startDate, endDate);

        var versions = policies.ToArray();

        var days = new List<LeaveCalculationDay>();

        for (var number = startDate.DayNumber;
             number <= endDate.DayNumber;
             number++)
        {
            var date = DateOnly.FromDayNumber(number);

            var policy = CalendarCalculation.ResolvePolicy(
                versions,
                date);

            if (policy.Id == Guid.Empty)
            {
                throw new InvalidOperationException(
                    "Calendar policy identity is required.");
            }

            days.Add(new LeaveCalculationDay(
                date,
                policy.Id,
                CalendarCalculation.IsWorkingDay(
                    policy,
                    date)));
        }

        return new LeaveCalculationDetails(
            CurrentSchemaVersion,
            days.AsReadOnly());
    }

    public static string Serialize(
        LeaveCalculationDetails details,
        DateOnly startDate,
        DateOnly endDate,
        int calculatedDays)
    {
        Validate(
            details,
            startDate,
            endDate,
            calculatedDays);

        return JsonSerializer.Serialize(
            details,
            JsonOptions);
    }

    public static LeaveCalculationDetails Deserialize(
        string json,
        DateOnly startDate,
        DateOnly endDate,
        int calculatedDays)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            throw new InvalidOperationException(
                "Leave calculation details are required.");
        }

        LeaveCalculationDetails details;

        try
        {
            details = JsonSerializer
                .Deserialize<LeaveCalculationDetails>(
                    json,
                    JsonOptions)
                ?? throw new InvalidOperationException(
                    "Leave calculation details are missing.");
        }
        catch (JsonException exception)
        {
            throw new InvalidOperationException(
                "Leave calculation details are invalid.",
                exception);
        }

        Validate(
            details,
            startDate,
            endDate,
            calculatedDays);

        return details;
    }

    public static void Validate(
        LeaveCalculationDetails details,
        DateOnly startDate,
        DateOnly endDate,
        int calculatedDays)
    {
        ArgumentNullException.ThrowIfNull(details);

        ValidateDateRange(startDate, endDate);

        if (details.SchemaVersion != CurrentSchemaVersion)
        {
            throw new InvalidOperationException(
                "Unsupported leave calculation schema version.");
        }

        var expectedLength =
            endDate.DayNumber - startDate.DayNumber + 1;

        if (details.Days is null ||
            details.Days.Count != expectedLength)
        {
            throw new InvalidOperationException(
                "Leave calculation date coverage is invalid.");
        }

        var actualWorkingDays = 0;

        for (var index = 0;
             index < expectedLength;
             index++)
        {
            var expectedDate = DateOnly.FromDayNumber(
                startDate.DayNumber + index);

            var day = details.Days[index];

            if (day is null ||
                day.Date != expectedDate ||
                day.CalendarPolicyVersionId == Guid.Empty)
            {
                throw new InvalidOperationException(
                    "Leave calculation day is invalid.");
            }

            if (day.IsWorkingDay)
            {
                actualWorkingDays++;
            }
        }

        if (calculatedDays < 0 ||
            actualWorkingDays != calculatedDays)
        {
            throw new InvalidOperationException(
                "Leave calculation working-day count mismatch.");
        }
    }

    private static void ValidateDateRange(
        DateOnly startDate,
        DateOnly endDate)
    {
        if (endDate < startDate ||
            startDate.Year != endDate.Year)
        {
            throw new ArgumentException(
                "Leave calculation must use a valid " +
                "same-year date range.");
        }
    }
}
