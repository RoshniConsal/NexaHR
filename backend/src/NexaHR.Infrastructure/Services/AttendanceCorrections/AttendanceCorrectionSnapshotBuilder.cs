using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Services.Attendance;

namespace NexaHR.Infrastructure.Services.AttendanceCorrections;

internal sealed class AttendanceCorrectionSnapshotBuilder
{
    private readonly AttendanceCalendarContext _calendar;

    internal AttendanceCorrectionSnapshotBuilder(
        AttendanceCalendarContext calendar)
    {
        _calendar = calendar;
    }

    internal static AttendanceCorrectionSnapshot CreateOriginal(
        Guid correctionId,
        Guid employeeId,
        DateOnly businessDate,
        AttendanceSession? session,
        Guid actorUserId,
        DateTime createdAtUtc)
    {
        ValidateIdentity(
            correctionId,
            employeeId,
            actorUserId,
            createdAtUtc);

        if (session is null)
        {
            return new AttendanceCorrectionSnapshot
            {
                Id = Guid.NewGuid(),

                AttendanceCorrectionRequestId =
                    correctionId,

                SnapshotKind =
                    AttendanceCorrectionSnapshotKinds.Original,

                RecordExists = false,

                BusinessDate = businessDate,

                CreatedAtUtc = createdAtUtc,

                CreatedByUserId = actorUserId
            };
        }

        return CreateFromSession(
            correctionId,
            employeeId,
            businessDate,
            session,
            AttendanceCorrectionSnapshotKinds.Original,
            actorUserId,
            createdAtUtc);
    }

    internal async Task<
        AttendanceServiceResult<AttendanceCorrectionSnapshot>>
        CreateProposedAsync(
            Guid correctionId,
            Guid employeeId,
            ValidatedCorrectionProposal proposal,
            Guid actorUserId,
            DateTime createdAtUtc,
            CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(proposal);

        ValidateIdentity(
            correctionId,
            employeeId,
            actorUserId,
            createdAtUtc);

        var calendar = await _calendar.ResolveDayAsync(
            proposal.BusinessDate,
            cancellationToken);

        if (!calendar.IsSuccess)
        {
            return AttendanceServiceResult<
                AttendanceCorrectionSnapshot>.Fail(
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
                    employeeId,
                    proposal.BusinessDate,
                    cancellationToken);
        }
        catch (AttendanceLeaveSnapshotException)
        {
            return AttendanceServiceResult<
                AttendanceCorrectionSnapshot>.Fail(
                    AttendanceResultStatus.Conflict,
                    "CORRECTION_LEAVE_SNAPSHOT_INVALID",
                    "Approved leave data is inconsistent. " +
                    "Contact HR for assistance.");
        }

        var clockIn = new DateTimeOffset(
            DateTime.SpecifyKind(
                proposal.ClockInAtUtc,
                DateTimeKind.Utc));

        var snapshot = new AttendanceCorrectionSnapshot
        {
            Id = Guid.NewGuid(),

            AttendanceCorrectionRequestId =
                correctionId,

            SnapshotKind =
                AttendanceCorrectionSnapshotKinds.Proposed,

            RecordExists = true,

            BusinessDate = proposal.BusinessDate,

            ClockInAtUtc = proposal.ClockInAtUtc,

            ClockOutAtUtc = proposal.ClockOutAtUtc,

            Location = proposal.Location,

            CalendarPolicyVersionId = day.Policy.Id,

            IsWorkingDay = day.IsWorkingDay,

            IsLate = AttendanceCalendarContext.IsLate(
                day,
                clockIn),

            IsAttendanceOnApprovedLeave =
                isOnApprovedLeave,

            AttendanceRowVersionSnapshot = null,

            CreatedAtUtc = createdAtUtc,

            CreatedByUserId = actorUserId
        };

        return AttendanceServiceResult<
            AttendanceCorrectionSnapshot>.Ok(snapshot);
    }

    internal static AttendanceCorrectionSnapshot CreateApplied(
        Guid correctionId,
        Guid employeeId,
        DateOnly businessDate,
        AttendanceSession session,
        Guid actorUserId,
        DateTime createdAtUtc)
    {
        ValidateIdentity(
            correctionId,
            employeeId,
            actorUserId,
            createdAtUtc);

        ArgumentNullException.ThrowIfNull(session);

        return CreateFromSession(
            correctionId,
            employeeId,
            businessDate,
            session,
            AttendanceCorrectionSnapshotKinds.Applied,
            actorUserId,
            createdAtUtc);
    }

    private static AttendanceCorrectionSnapshot CreateFromSession(
        Guid correctionId,
        Guid employeeId,
        DateOnly businessDate,
        AttendanceSession session,
        string snapshotKind,
        Guid actorUserId,
        DateTime createdAtUtc)
    {
        if (session.Id == Guid.Empty ||
            session.EmployeeId != employeeId ||
            session.BusinessDate != businessDate)
        {
            throw new InvalidOperationException(
                "Attendance session does not match " +
                "the correction employee and business date.");
        }

        if (session.CalendarPolicyVersionId == Guid.Empty ||
            session.RowVersion is not { Length: 8 } ||
            string.IsNullOrWhiteSpace(session.Location) ||
            session.Location.Length > 200)
        {
            throw new InvalidOperationException(
                "Attendance session snapshot data is invalid.");
        }

        if (session.ClockOutAtUtc.HasValue &&
            session.ClockOutAtUtc.Value <=
                session.ClockInAtUtc)
        {
            throw new InvalidOperationException(
                "Attendance session clock order is invalid.");
        }

        if (session.IsLate && !session.IsWorkingDay)
        {
            throw new InvalidOperationException(
                "Nonworking attendance cannot be classified late.");
        }

        return new AttendanceCorrectionSnapshot
        {
            Id = Guid.NewGuid(),

            AttendanceCorrectionRequestId =
                correctionId,

            SnapshotKind = snapshotKind,

            RecordExists = true,

            BusinessDate = session.BusinessDate,

            ClockInAtUtc = DateTime.SpecifyKind(
                session.ClockInAtUtc,
                DateTimeKind.Utc),

            ClockOutAtUtc =
                session.ClockOutAtUtc.HasValue
                    ? DateTime.SpecifyKind(
                        session.ClockOutAtUtc.Value,
                        DateTimeKind.Utc)
                    : null,

            Location = session.Location,

            CalendarPolicyVersionId =
                session.CalendarPolicyVersionId,

            IsWorkingDay = session.IsWorkingDay,

            IsLate = session.IsLate,

            IsAttendanceOnApprovedLeave =
                session.IsAttendanceOnApprovedLeave,

            AttendanceRowVersionSnapshot =
                session.RowVersion.ToArray(),

            CreatedAtUtc = createdAtUtc,

            CreatedByUserId = actorUserId
        };
    }

    private static void ValidateIdentity(
        Guid correctionId,
        Guid employeeId,
        Guid actorUserId,
        DateTime createdAtUtc)
    {
        if (correctionId == Guid.Empty ||
            employeeId == Guid.Empty ||
            actorUserId == Guid.Empty)
        {
            throw new ArgumentException(
                "Correction, employee and actor IDs are required.");
        }

        if (createdAtUtc.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException(
                "Snapshot creation timestamp must be UTC.");
        }
    }
}
