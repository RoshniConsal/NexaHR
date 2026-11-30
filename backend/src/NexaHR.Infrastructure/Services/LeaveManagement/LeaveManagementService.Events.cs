using NexaHR.Application.DTOs.Audit;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

public sealed partial class LeaveManagementService
{
    private void StageLeaveAudit(
        Guid actorUserId,
        string actorRole,
        Guid requestId,
        string action)
    {
        if (_db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Leave audit requires a transaction.");
        }

        _audit.StageEvent(new AuditWriteRequest
        {
            ActorUserId = actorUserId,
            ActorRole = actorRole,
            Module = "Leave",
            Action = action,
            EntityType = "LeaveRequest",
            EntityId = requestId,
            Outcome = "success"
        });
    }

    private void StageLeaveNotification(
        Guid recipientUserId,
        string type,
        string title,
        string message,
        DateTime nowUtc)
    {
        if (_db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Leave notification requires a transaction.");
        }

        if (recipientUserId == Guid.Empty)
        {
            throw new ArgumentException(
                "A notification recipient is required.");
        }

        _db.Notifications.Add(new Notification
        {
            RecipientUserId = recipientUserId,
            Type = type,
            Title = title,
            Message = message,
            TargetType = null,
            TargetId = null,
            IsRead = false,
            CreatedAtUtc = nowUtc
        });
    }

    private async Task StageLeaveSubmissionNotificationsAsync(
        LeaveRequest request,
        DateTime nowUtc,
        CancellationToken cancellationToken)
    {
        StageLeaveNotification(
            request.CreatedByUserId,
            "LeaveRequestSubmitted",
            "Leave request submitted",
            "Your leave request was submitted successfully.",
            nowUtc);

        var approvers = await _users.GetUsersInRoleAsync(
            request.RequiredApproverRole);

        foreach (var approver in approvers)
        {
            cancellationToken.ThrowIfCancellationRequested();

            if (approver.Id == request.CreatedByUserId ||
                !approver.IsActive ||
                !approver.EmailConfirmed ||
                await _users.IsLockedOutAsync(approver))
            {
                continue;
            }

            var roles = await _users.GetRolesAsync(approver);

            if (roles.Count != 1 ||
                roles[0] != request.RequiredApproverRole)
            {
                continue;
            }

            StageLeaveNotification(
                approver.Id,
                "LeaveApprovalRequired",
                "Leave approval required",
                "A leave request is awaiting your review.",
                nowUtc);
        }
    }
}
