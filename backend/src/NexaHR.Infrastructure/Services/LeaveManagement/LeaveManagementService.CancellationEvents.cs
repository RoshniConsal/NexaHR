using NexaHR.Application.DTOs.Audit;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.LeaveManagement;

public sealed partial class LeaveManagementService
{
    private void StageCancellationAudit(
        Guid actorUserId,
        string actorRole,
        Guid cancellationId,
        string action)
    {
        if (_db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException(
                "Cancellation audit requires a transaction.");
        }

        if (cancellationId == Guid.Empty)
        {
            throw new ArgumentException(
                "A cancellation identifier is required.");
        }

        _audit.StageEvent(new AuditWriteRequest
        {
            ActorUserId = actorUserId,
            ActorRole = actorRole,
            Module = "Leave",
            Action = action,
            EntityType = "LeaveCancellationRequest",
            EntityId = cancellationId,
            Outcome = "success"
        });
    }

    private async Task
        StageCancellationSubmissionNotificationsAsync(
            LeaveCancellationRequest cancellation,
            DateTime nowUtc,
            CancellationToken cancellationToken)
    {
        StageLeaveNotification(
            cancellation.CreatedByUserId,
            "LeaveCancellationSubmitted",
            "Leave cancellation submitted",
            "Your leave cancellation request was submitted.",
            nowUtc);

        var approvers =
            await _users.GetUsersInRoleAsync(
                cancellation.RequiredApproverRole);

        foreach (var approver in approvers)
        {
            cancellationToken.ThrowIfCancellationRequested();

            if (approver.Id == cancellation.CreatedByUserId ||
                !approver.IsActive ||
                !approver.EmailConfirmed ||
                await _users.IsLockedOutAsync(approver))
            {
                continue;
            }

            var roles =
                await _users.GetRolesAsync(approver);

            if (roles.Count != 1 ||
                roles[0] != cancellation.RequiredApproverRole)
            {
                continue;
            }

            StageLeaveNotification(
                approver.Id,
                "LeaveCancellationApprovalRequired",
                "Leave cancellation approval required",
                "A leave cancellation request awaits your review.",
                nowUtc);
        }
    }
}
