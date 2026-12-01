using Microsoft.EntityFrameworkCore;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Attendance;

namespace NexaHR.Infrastructure.Services.AttendanceCorrections;

internal sealed class AttendanceCorrectionApplier
{
    private readonly NexaHRDbContext _db;

    private readonly AttendanceCalendarContext _calendar;

    internal AttendanceCorrectionApplier(
        NexaHRDbContext db,
        AttendanceCalendarContext calendar)
    {
        _db = db;
        _calendar = calendar;
    }

    internal async Task<
        AttendanceServiceResult<AttendanceSession>>
        ApplyAsync(
            AttendanceCorrectionRequest correction,
            AttendanceCorrectionSnapshot original,
            AttendanceCorrectionSnapshot proposed,
            Employee employee,
            Guid actorUserId,
            DateTimeOffset now,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(correction);
        ArgumentNullException.ThrowIfNull(original);
        ArgumentNullException.ThrowIfNull(proposed);
        ArgumentNullException.ThrowIfNull(employee);

        if (_db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Attendance correction requires an active transaction.");
        }

        if (actorUserId == Guid.Empty ||
            actorUserId == correction.CreatedByUserId ||
            actorUserId == employee.UserId ||
            correction.EmployeeId != employee.Id ||
            correction.CreatedByUserId != employee.UserId ||
            correction.Status != AttendanceCorrectionStatuses.Pending)
        {
            return Conflict(
                "CORRECTION_INVALID_APPLICATION_CONTEXT",
                "The correction cannot be applied in this context.");
        }

        if (!employee.IsActive ||
            correction.BusinessDate < employee.JoiningDate)
        {
            return Conflict(
                "CORRECTION_EMPLOYEE_NOT_ELIGIBLE",
                "The employee is not eligible for this correction.");
        }

        if (proposed.AttendanceCorrectionRequestId !=
                correction.Id ||
            proposed.SnapshotKind !=
                AttendanceCorrectionSnapshotKinds.Proposed ||
            !proposed.RecordExists ||
            proposed.BusinessDate != correction.BusinessDate ||
            !proposed.ClockInAtUtc.HasValue ||
            proposed.AttendanceRowVersionSnapshot is not null)
        {
            return Conflict(
                "CORRECTION_PROPOSAL_INVALID",
                "The proposed attendance snapshot is invalid.");
        }

        if (!AttendanceValidation.TryNormalizeLocation(
                proposed.Location,
                out var location))
        {
            return Conflict(
                "CORRECTION_LOCATION_INVALID",
                "The proposed attendance location is invalid.");
        }

        var clockIn = new DateTimeOffset(
            DateTime.SpecifyKind(
                proposed.ClockInAtUtc.Value,
                DateTimeKind.Utc));

        DateTimeOffset? clockOut =
            proposed.ClockOutAtUtc.HasValue
                ? new DateTimeOffset(
                    DateTime.SpecifyKind(
                        proposed.ClockOutAtUtc.Value,
                        DateTimeKind.Utc))
                : null;

        var today =
            AttendanceCalendarContext.GetBusinessDate(now);

        if (correction.BusinessDate > today ||
            clockIn > now ||
            AttendanceCalendarContext.GetBusinessDate(clockIn)
                != correction.BusinessDate)
        {
            return Conflict(
                "CORRECTION_CLOCK_IN_INVALID",
                "The proposed clock-in date or time is invalid.");
        }

        if (clockOut.HasValue &&
            (clockOut.Value > now ||
             clockOut.Value <= clockIn ||
             AttendanceCalendarContext.GetBusinessDate(
                 clockOut.Value) != correction.BusinessDate))
        {
            return Conflict(
                "CORRECTION_CLOCK_OUT_INVALID",
                "The proposed clock-out date or time is invalid.");
        }

        var current = await _db.AttendanceSessions
            .SingleOrDefaultAsync(
                x => x.EmployeeId == employee.Id &&
                     x.BusinessDate == correction.BusinessDate,
                cancellationToken);

        if (!AttendanceCorrectionConcurrency.MatchesOriginalRecord(
                correction,
                original,
                current))
        {
            return Conflict(
                "CORRECTION_ORIGINAL_RECORD_CHANGED",
                "Attendance changed after submission. " +
                "Reject the stale request and submit a fresh correction.");
        }

        var calendar = await _calendar.ResolveDayAsync(
            correction.BusinessDate,
            cancellationToken);

        if (!calendar.IsSuccess)
        {
            return AttendanceServiceResult<AttendanceSession>.Fail(
                calendar.Status,
                calendar.ErrorCode
                    ?? "CORRECTION_CALENDAR_UNAVAILABLE",
                calendar.Message
                    ?? "Attendance calendar is unavailable.");
        }

        var day = calendar.Data!;

        bool isOnApprovedLeave;

        try
        {
            isOnApprovedLeave =
                await _calendar.IsOnApprovedLeaveAsync(
                    employee.Id,
                    correction.BusinessDate,
                    cancellationToken);
        }
        catch (AttendanceLeaveSnapshotException)
        {
            return Conflict(
                "CORRECTION_LEAVE_SNAPSHOT_INVALID",
                "Approved leave data is inconsistent. " +
                "Contact HR for assistance.");
        }

        var isLate =
            AttendanceCalendarContext.IsLate(
                day,
                clockIn);

        AttendanceSession session;

        if (current is null)
        {
            session = new AttendanceSession
            {
                Id = Guid.NewGuid(),

                EmployeeId = employee.Id,

                BusinessDate = correction.BusinessDate,

                CreatedAtUtc = now.UtcDateTime,

                CreatedByUserId = actorUserId
            };
        }
        else
        {
            session = current;

            _db.Entry(session)
                .Property(x => x.RowVersion)
                .OriginalValue =
                    correction.OriginalAttendanceRowVersion!
                        .ToArray();

            session.UpdatedAtUtc = now.UtcDateTime;

            session.UpdatedByUserId = actorUserId;
        }

        session.ClockInAtUtc = clockIn.UtcDateTime;

        session.ClockOutAtUtc = clockOut?.UtcDateTime;

        session.Location = location;

        session.CalendarPolicyVersionId = day.Policy.Id;

        session.IsWorkingDay = day.IsWorkingDay;

        session.IsLate = isLate;

        session.IsAttendanceOnApprovedLeave =
            isOnApprovedLeave;

        if (current is null)
        {
            _db.AttendanceSessions.Add(session);
        }

        // The decision service owns SaveChanges and transaction
        // completion. No independent save or commit occurs here.

        return AttendanceServiceResult<AttendanceSession>.Ok(
            session);
    }

    private static AttendanceServiceResult<AttendanceSession>
        Conflict(string code, string message)
    {
        return AttendanceServiceResult<AttendanceSession>.Fail(
            AttendanceResultStatus.Conflict,
            code,
            message);
    }
}
