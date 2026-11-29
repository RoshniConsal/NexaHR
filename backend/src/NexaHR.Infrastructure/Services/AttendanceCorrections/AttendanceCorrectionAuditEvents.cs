using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.AttendanceCorrections;

internal sealed class AttendanceCorrectionAuditEvents
{
    private readonly IAuditWriter _audit;

    internal AttendanceCorrectionAuditEvents(
        IAuditWriter audit)
    {
        _audit = audit;
    }

    internal void StageSubmission(
        AttendanceCorrectionRequest correction)
    {
        if (correction.Status !=
                AttendanceCorrectionStatuses.Pending ||
            (correction.RequesterRole != AppRoles.Employee &&
             correction.RequesterRole != AppRoles.HRManager) ||
            correction.RequiredApproverRole !=
                AttendanceCorrectionAccess.GetRequiredApproverRole(
                    correction.RequesterRole))
        {
            throw new InvalidOperationException(
                "Invalid correction submission audit state.");
        }

        Stage(
            correction,
            correction.CreatedByUserId,
            correction.RequesterRole,
            "AttendanceCorrectionSubmitted");
    }

    internal void StageDecision(
        AttendanceCorrectionRequest correction,
        AttendanceCorrectionDecision decision)
    {
        if (decision.AttendanceCorrectionRequestId !=
                correction.Id ||
            correction.Status != decision.Decision ||
            correction.UpdatedByUserId !=
                decision.DecidedByUserId ||
            decision.DecidedByUserId ==
                correction.CreatedByUserId ||
            decision.DecidedByRole !=
                correction.RequiredApproverRole ||
            decision.DecidedByRole !=
                AttendanceCorrectionAccess.GetRequiredApproverRole(
                    correction.RequesterRole))
        {
            throw new InvalidOperationException(
                "Invalid correction decision audit state.");
        }

        var action = decision.Decision switch
        {
            AttendanceCorrectionStatuses.Approved
                => "AttendanceCorrectionApproved",

            AttendanceCorrectionStatuses.Rejected
                => "AttendanceCorrectionRejected",

            _ => throw new InvalidOperationException(
                "Invalid correction audit decision.")
        };

        Stage(
            correction,
            decision.DecidedByUserId,
            decision.DecidedByRole,
            action);
    }

    private void Stage(
        AttendanceCorrectionRequest correction,
        Guid actorUserId,
        string actorRole,
        string action)
    {
        if (correction.Id == Guid.Empty ||
            correction.EmployeeId == Guid.Empty ||
            actorUserId == Guid.Empty)
        {
            throw new InvalidOperationException(
                "Invalid correction audit identity.");
        }

        var auditId = _audit.StageEvent(
            new AuditWriteRequest
            {
                ActorUserId = actorUserId,
                ActorRole = actorRole,
                Module = "Attendance",
                Action = action,
                EntityType = "AttendanceCorrectionRequest",
                EntityId = correction.Id,
                Outcome = "success"
            });

        if (auditId == Guid.Empty)
        {
            throw new InvalidOperationException(
                "Correction audit staging failed.");
        }
    }
}
