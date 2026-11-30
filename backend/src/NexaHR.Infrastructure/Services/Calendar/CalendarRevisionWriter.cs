using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Calendar;

internal sealed class CalendarRevisionWriter
{
    private readonly NexaHRDbContext _db;

    public CalendarRevisionWriter(NexaHRDbContext db)
    {
        _db = db;
    }

    public async Task<
        CalendarServiceResult<CalendarPolicyVersion>>
        PrepareRevisionAsync(
            Guid actorUserId,
            DateOnly effectiveFrom,
            byte[] expectedRowVersion,
            string changeReason,
            CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        EnsureSerializableTransaction();

        if (actorUserId == Guid.Empty)
        {
            return Fail(
                CalendarResultStatus.Unauthorized,
                "AUTH_REQUIRED",
                "An authenticated actor is required.");
        }

        var today = CalendarBusinessClock.Today;

        if (!CalendarWriteValidation.IsValidEffectiveDate(
                effectiveFrom, today))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_EFFECTIVE_DATE",
                "The effective date must be in the future.");
        }

        if (!CalendarWriteValidation.TryNormalizeChangeReason(
                changeReason, out var normalizedReason))
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_CHANGE_REASON",
                "A valid change reason is required.");
        }

        if (expectedRowVersion.Length != 8)
        {
            return Fail(
                CalendarResultStatus.ValidationError,
                "INVALID_ROW_VERSION",
                "A valid concurrency token is required.");
        }

        var latest = await _db.CalendarPolicyVersions
            .AsNoTracking()
            .Include(x => x.Holidays)
            .OrderByDescending(x => x.VersionNumber)
            .FirstOrDefaultAsync(cancellationToken);

        if (latest is null)
        {
            return Fail(
                CalendarResultStatus.Conflict,
                "CALENDAR_NOT_INITIALIZED",
                "The company calendar is not initialized.");
        }

        if (!CalendarWriteValidation.MatchesRowVersion(
                latest, expectedRowVersion))
        {
            return Fail(
                CalendarResultStatus.Conflict,
                "CALENDAR_VERSION_CONFLICT",
                "The calendar changed. Reload and retry.");
        }

        if (!CalendarWriteValidation.CanAppendRevision(
                latest, effectiveFrom))
        {
            return Fail(
                CalendarResultStatus.Conflict,
                "CALENDAR_REVISION_ORDER_CONFLICT",
                "The effective date precedes a scheduled version.");
        }

        if (latest.VersionNumber == int.MaxValue)
        {
            return Fail(
                CalendarResultStatus.Conflict,
                "CALENDAR_VERSION_LIMIT",
                "The calendar version limit has been reached.");
        }

        var revision = new CalendarPolicyVersion
        {
            Id = Guid.NewGuid(),
            VersionNumber = latest.VersionNumber + 1,
            EffectiveFrom = effectiveFrom,
            WorkingDaysMask = latest.WorkingDaysMask,
            StandardStartTime = latest.StandardStartTime,
            GraceMinutes = latest.GraceMinutes,
            BusinessTimeZone = CalendarDefaults.BusinessTimeZone,
            ChangeReason = normalizedReason,
            CreatedAtUtc = DateTime.UtcNow,
            CreatedByUserId = actorUserId
        };

        foreach (var holiday in latest.Holidays)
        {
            revision.Holidays.Add(new CalendarHoliday
            {
                Id = Guid.NewGuid(),

                // Preserve the logical holiday identity
                // across calendar policy versions.
                HolidayId = holiday.HolidayId,

                CalendarPolicyVersionId = revision.Id,
                CalendarPolicyVersion = revision,
                HolidayDate = holiday.HolidayDate,
                Name = holiday.Name
            });
        }

        // Preparation only. The caller must authorize
        // the operation, apply the requested changes,
        // evaluate pending-request impacts, stage audit,
        // save changes and commit the transaction.

        return CalendarServiceResult<
            CalendarPolicyVersion>.Ok(revision);
    }

    public void StageRevision(
        CalendarPolicyVersion revision)
    {
        EnsureSerializableTransaction();

        if (_db.Entry(revision).State !=
            EntityState.Detached)
        {
            throw new InvalidOperationException(
                "The calendar revision is already tracked.");
        }

        if (!CalendarBusinessClock.IsFutureEffective(
                revision.EffectiveFrom))
        {
            throw new InvalidOperationException(
                "The calendar revision must remain future-effective.");
        }

        if (!CalendarDefaults.IsValidWorkingDaysMask(
                revision.WorkingDaysMask) ||
            !CalendarWriteValidation.IsValidAttendancePolicy(
                revision.StandardStartTime,
                revision.GraceMinutes))
        {
            throw new InvalidOperationException(
                "The calendar policy is invalid.");
        }

        if (revision.Holidays
                .GroupBy(x => x.HolidayDate)
                .Any(x => x.Count() > 1) ||
            revision.Holidays
                .GroupBy(x => x.HolidayId)
                .Any(x => x.Count() > 1))
        {
            throw new InvalidOperationException(
                "Duplicate calendar holidays are not allowed.");
        }

        _db.CalendarPolicyVersions.Add(revision);
    }

    private void EnsureSerializableTransaction()
    {
        var transaction = _db.Database.CurrentTransaction;

        if (transaction is null ||
            transaction.GetDbTransaction().IsolationLevel !=
                IsolationLevel.Serializable)
        {
            throw new InvalidOperationException(
                "A serializable calendar transaction is required.");
        }
    }

    private static CalendarServiceResult<
        CalendarPolicyVersion> Fail(
            CalendarResultStatus status,
            string code,
            string message)
    {
        return CalendarServiceResult<
            CalendarPolicyVersion>.Fail(
                status, code, message);
    }
}
