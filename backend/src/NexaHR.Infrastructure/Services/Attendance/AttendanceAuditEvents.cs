using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Attendance;

internal sealed class AttendanceAuditEvents
{
    private readonly IAuditWriter _audit;

    internal AttendanceAuditEvents(
        IAuditWriter audit)
    {
        _audit = audit;
    }

    internal void StageClockIn(
        Guid actorUserId,
        string actorRole,
        AttendanceSession session)
    {
        if (session.CreatedByUserId != actorUserId ||
            session.ClockOutAtUtc.HasValue)
        {
            throw new InvalidOperationException(
                "Invalid clock-in audit state.");
        }

        Stage(
            actorUserId,
            actorRole,
            session,
            "AttendanceClockedIn");
    }

    internal void StageClockOut(
        Guid actorUserId,
        string actorRole,
        AttendanceSession session)
    {
        if (session.UpdatedByUserId != actorUserId ||
            !session.ClockOutAtUtc.HasValue ||
            session.ClockOutAtUtc.Value <=
                session.ClockInAtUtc)
        {
            throw new InvalidOperationException(
                "Invalid clock-out audit state.");
        }

        Stage(
            actorUserId,
            actorRole,
            session,
            "AttendanceClockedOut");
    }

    private void Stage(
        Guid actorUserId,
        string actorRole,
        AttendanceSession session,
        string action)
    {
        if (actorUserId == Guid.Empty ||
            session.Id == Guid.Empty ||
            session.EmployeeId == Guid.Empty ||
            session.CalendarPolicyVersionId == Guid.Empty)
        {
            throw new InvalidOperationException(
                "Invalid attendance audit identity.");
        }

        if (actorRole != AppRoles.Employee &&
            actorRole != AppRoles.HRManager)
        {
            throw new InvalidOperationException(
                "Invalid attendance audit actor role.");
        }

        var auditId = _audit.StageEvent(
            new AuditWriteRequest
            {
                ActorUserId = actorUserId,
                ActorRole = actorRole,
                Module = "Attendance",
                Action = action,
                EntityType = "AttendanceSession",
                EntityId = session.Id,
                Outcome = "success"
            });

        if (auditId == Guid.Empty)
        {
            throw new InvalidOperationException(
                "Attendance audit staging failed.");
        }
    }
}
