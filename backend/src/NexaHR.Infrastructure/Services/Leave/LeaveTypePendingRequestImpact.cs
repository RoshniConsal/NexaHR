using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Leave;

internal sealed class LeaveTypePendingRequestImpact
{
    private readonly NexaHRDbContext _db;

    public LeaveTypePendingRequestImpact(
        NexaHRDbContext db)
    {
        _db = db;
    }

    internal async Task<
        IReadOnlyList<LeaveTypeAffectedRequestResponse>>
        StageAsync(
            Guid leaveTypeId,
            Guid actorUserId,
            string impactReason,
            DateTime changedAtUtc,
            CancellationToken cancellationToken = default)
    {
        var transaction =
            _db.Database.CurrentTransaction;

        if (transaction is null ||
            transaction.GetDbTransaction().IsolationLevel !=
                IsolationLevel.Serializable)
        {
            throw new InvalidOperationException(
                "A serializable transaction is required.");
        }

        if (leaveTypeId == Guid.Empty ||
            actorUserId == Guid.Empty ||
            string.IsNullOrWhiteSpace(impactReason) ||
            changedAtUtc.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException(
                "Invalid leave type impact information.");
        }

        var pendingRequests =
            await _db.LeaveRequests
                .Where(x =>
                    x.LeaveTypeId == leaveTypeId &&
                    x.Status == LeaveStatuses.Pending)
                .OrderBy(x => x.StartDate)
                .ThenBy(x => x.Id)
                .ToListAsync(cancellationToken);

        var affected =
            new List<LeaveTypeAffectedRequestResponse>(
                pendingRequests.Count);

        foreach (var request in pendingRequests)
        {
            if (!request.RequiresRevalidation)
            {
                request.RequiresRevalidation = true;
                request.UpdatedAtUtc = changedAtUtc;
                request.UpdatedByUserId = actorUserId;
            }

            affected.Add(
                new LeaveTypeAffectedRequestResponse(
                    request.Id,
                    request.EmployeeId,
                    request.StartDate,
                    request.EndDate,
                    request.RequestedDays,
                    impactReason,
                    true));
        }

        return affected.AsReadOnly();
    }
}
