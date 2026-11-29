using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Leave;

internal sealed class LeaveTypeAuditEvents
{
    private readonly IAuditWriter _audit;

    public LeaveTypeAuditEvents(IAuditWriter audit)
    {
        _audit = audit;
    }

    internal Guid StageCreated(
        Guid actorUserId,
        LeaveTypePolicyVersion revision)
    {
        ArgumentNullException.ThrowIfNull(revision);

        if (revision.VersionNumber != 1 ||
            !revision.IsActive)
        {
            throw new InvalidOperationException(
                "Invalid initial leave type policy revision.");
        }

        return Stage(
            actorUserId,
            revision,
            "LeaveTypeCreated");
    }

    internal Guid StageUpdated(
        Guid actorUserId,
        LeaveTypePolicyVersion revision)
    {
        ArgumentNullException.ThrowIfNull(revision);

        if (revision.VersionNumber <= 1 ||
            !revision.IsActive)
        {
            throw new InvalidOperationException(
                "Invalid updated leave type policy revision.");
        }

        return Stage(
            actorUserId,
            revision,
            "LeaveTypeUpdated");
    }

    internal Guid StageArchived(
        Guid actorUserId,
        LeaveTypePolicyVersion revision)
    {
        ArgumentNullException.ThrowIfNull(revision);

        if (revision.VersionNumber <= 1 ||
            revision.IsActive)
        {
            throw new InvalidOperationException(
                "Invalid archived leave type policy revision.");
        }

        return Stage(
            actorUserId,
            revision,
            "LeaveTypeArchived");
    }

    private Guid Stage(
        Guid actorUserId,
        LeaveTypePolicyVersion revision,
        string action)
    {
        if (actorUserId == Guid.Empty ||
            revision.Id == Guid.Empty ||
            revision.LeaveTypeId == Guid.Empty ||
            revision.CreatedByUserId != actorUserId)
        {
            throw new InvalidOperationException(
                "Invalid leave type audit identity.");
        }

        // Calling service must verify HR authorization
        // and own the database transaction.

        var auditId = _audit.StageEvent(
            new AuditWriteRequest
            {
                ActorUserId = actorUserId,
                ActorRole = AppRoles.HRManager,
                Module = "Leave",
                Action = action,
                EntityType = "LeaveTypePolicyVersion",
                EntityId = revision.Id,
                Outcome = "success"
            });

        if (auditId == Guid.Empty)
        {
            throw new InvalidOperationException(
                "Leave type audit staging failed.");
        }

        return auditId;
    }
}
