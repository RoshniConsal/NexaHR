using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Calendar;

internal static class HolidayRevisionPreparation
{
    public static CalendarServiceResult<CalendarHoliday>
        Create(
            CalendarPolicyVersion revision,
            DateOnly? holidayDate,
            string? name,
            DateOnly businessToday)
    {
        if (!holidayDate.HasValue ||
            !CalendarWriteValidation.IsValidHolidayDate(
                holidayDate.Value,
                revision.EffectiveFrom,
                businessToday))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_HOLIDAY_DATE",
                "The holiday must be future-effective.");
        }

        if (!CalendarWriteValidation.TryNormalizeHolidayName(
                name, out var normalizedName))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_HOLIDAY_NAME",
                "A valid holiday name is required.");
        }

        if (revision.Holidays.Any(
                x => x.HolidayDate == holidayDate.Value))
        {
            return Fail(
                CalendarResultStatus.Conflict,
                "DUPLICATE_HOLIDAY_DATE",
                "A holiday already exists on this date.");
        }

        var holiday = new CalendarHoliday
        {
            Id = Guid.NewGuid(),
            HolidayId = Guid.NewGuid(),
            CalendarPolicyVersionId = revision.Id,
            CalendarPolicyVersion = revision,
            HolidayDate = holidayDate.Value,
            Name = normalizedName
        };

        revision.Holidays.Add(holiday);

        return CalendarServiceResult<CalendarHoliday>
            .Ok(holiday);
    }

    public static CalendarServiceResult<CalendarHoliday>
        Update(
            CalendarPolicyVersion revision,
            Guid holidayId,
            DateOnly? holidayDate,
            string? name,
            DateOnly businessToday)
    {
        var holiday = revision.Holidays.SingleOrDefault(
            x => x.HolidayId == holidayId);

        if (holiday is null)
        {
            return Fail(
                CalendarResultStatus.NotFound,
                "HOLIDAY_NOT_FOUND",
                "The holiday was not found.");
        }

        var proposedDate =
            holidayDate ?? holiday.HolidayDate;

        if (!CalendarWriteValidation.IsValidHolidayDate(
                holiday.HolidayDate,
                revision.EffectiveFrom,
                businessToday) ||
            !CalendarWriteValidation.IsValidHolidayDate(
                proposedDate,
                revision.EffectiveFrom,
                businessToday))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_HOLIDAY_DATE",
                "Historical holidays cannot be changed.");
        }

        var proposedName = holiday.Name;

        if (name is not null &&
            !CalendarWriteValidation.TryNormalizeHolidayName(
                name, out proposedName))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_HOLIDAY_NAME",
                "A valid holiday name is required.");
        }

        if (revision.Holidays.Any(x =>
                x.HolidayId != holidayId &&
                x.HolidayDate == proposedDate))
        {
            return Fail(
                CalendarResultStatus.Conflict,
                "DUPLICATE_HOLIDAY_DATE",
                "A holiday already exists on this date.");
        }

        if (holiday.HolidayDate == proposedDate &&
            holiday.Name == proposedName)
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "NO_HOLIDAY_CHANGES",
                "No holiday changes were provided.");
        }

        holiday.HolidayDate = proposedDate;
        holiday.Name = proposedName;

        return CalendarServiceResult<CalendarHoliday>
            .Ok(holiday);
    }

    public static CalendarServiceResult<CalendarHoliday>
        Delete(
            CalendarPolicyVersion revision,
            Guid holidayId,
            DateOnly businessToday)
    {
        var holiday = revision.Holidays.SingleOrDefault(
            x => x.HolidayId == holidayId);

        if (holiday is null)
        {
            return Fail(
                CalendarResultStatus.NotFound,
                "HOLIDAY_NOT_FOUND",
                "The holiday was not found.");
        }

        if (!CalendarWriteValidation.IsValidHolidayDate(
                holiday.HolidayDate,
                revision.EffectiveFrom,
                businessToday))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "HISTORICAL_HOLIDAY",
                "Historical holidays cannot be removed.");
        }

        revision.Holidays.Remove(holiday);

        return CalendarServiceResult<CalendarHoliday>
            .Ok(holiday);
    }

    private static CalendarServiceResult<CalendarHoliday>
        Fail(
            CalendarResultStatus status,
            string code,
            string message)
    {
        return CalendarServiceResult<CalendarHoliday>
            .Fail(status, code, message);
    }
}
