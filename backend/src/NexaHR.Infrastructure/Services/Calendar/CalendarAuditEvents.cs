using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Calendar;

internal sealed class CalendarAuditEvents
{
    private readonly IAuditWriter _audit;

    public CalendarAuditEvents(IAuditWriter audit)
    {
        _audit = audit;
    }

    public Guid StageCalendarUpdated(
        Guid actorUserId,
        CalendarPolicyVersion revision)
    {
        ArgumentNullException.ThrowIfNull(revision);

        if (revision.CreatedByUserId != actorUserId)
        {
            throw new InvalidOperationException(
                "Calendar revision actor mismatch.");
        }

        return Stage(
            actorUserId,
            "CalendarPolicyUpdated",
            "CalendarPolicyVersion",
            revision.Id);
    }

    public Guid StageHolidayCreated(
        Guid actorUserId,
        Guid holidayId)
    {
        return Stage(
            actorUserId,
            "HolidayCreated",
            "CalendarHoliday",
            holidayId);
    }

    public Guid StageHolidayUpdated(
        Guid actorUserId,
        Guid holidayId)
    {
        return Stage(
            actorUserId,
            "HolidayUpdated",
            "CalendarHoliday",
            holidayId);
    }

    public Guid StageHolidayDeleted(
        Guid actorUserId,
        Guid holidayId)
    {
        return Stage(
            actorUserId,
            "HolidayDeleted",
            "CalendarHoliday",
            holidayId);
    }

    private Guid Stage(
        Guid actorUserId,
        string action,
        string entityType,
        Guid entityId)
    {
        if (actorUserId == Guid.Empty ||
            entityId == Guid.Empty)
        {
            throw new ArgumentException(
                "Valid audit actor and entity identifiers are required.");
        }

        // The calling service must verify HR Manager
        // authorization before invoking this component.

        var auditId = _audit.StageEvent(
            new AuditWriteRequest
            {
                ActorUserId = actorUserId,
                ActorRole = AppRoles.HRManager,
                Module = "Calendar",
                Action = action,
                EntityType = entityType,
                EntityId = entityId,
                Outcome = "success"
            });

        if (auditId == Guid.Empty)
        {
            throw new InvalidOperationException(
                "Calendar audit staging returned an invalid identifier.");
        }

        return auditId;
    }
}
