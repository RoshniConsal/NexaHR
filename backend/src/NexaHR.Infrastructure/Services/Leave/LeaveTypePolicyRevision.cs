using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Leave;

internal sealed class LeaveTypePolicyRevision
{
    private readonly NexaHRDbContext _db;

    public LeaveTypePolicyRevision(
        NexaHRDbContext db)
    {
        _db = db;
    }

    internal async Task<LeaveTypePolicyVersion?>
        GetLatestAsync(
            Guid leaveTypeId,
            CancellationToken cancellationToken = default)
    {
        return await _db.LeaveTypePolicyVersions
            .AsNoTracking()
            .Where(x => x.LeaveTypeId == leaveTypeId)
            .OrderByDescending(x => x.VersionNumber)
            .FirstOrDefaultAsync(cancellationToken);
    }

    internal LeaveTypePolicyVersion StageRevision(
        LeaveType leaveType,
        int versionNumber,
        Guid actorUserId,
        string changeReason,
        DateTime createdAtUtc)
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

        if (leaveType.Id == Guid.Empty ||
            actorUserId == Guid.Empty ||
            versionNumber < 1 ||
            createdAtUtc.Kind != DateTimeKind.Utc)
        {
            throw new ArgumentException(
                "Invalid leave type policy revision.");
        }

        if (!LeaveTypeValidation.TryNormalizeChangeReason(
                changeReason,
                out var reason))
        {
            throw new ArgumentException(
                "A valid change reason is required.",
                nameof(changeReason));
        }

        if (!LeaveTypeValidation.TryNormalizeName(
                leaveType.Name,
                out var name,
                out var normalizedName) ||
            name != leaveType.Name ||
            normalizedName != leaveType.NormalizedName)
        {
            throw new InvalidOperationException(
                "Leave type name is not normalized.");
        }

        if (!LeaveTypeValidation.TryNormalizeDescription(
                leaveType.Description,
                out var description) ||
            description != leaveType.Description)
        {
            throw new InvalidOperationException(
                "Leave type description is not normalized.");
        }

        var state = _db.Entry(leaveType).State;

        if (state == EntityState.Detached ||
            state == EntityState.Deleted)
        {
            throw new InvalidOperationException(
                "The leave type must be tracked.");
        }

        var revision = new LeaveTypePolicyVersion
        {
            Id = Guid.NewGuid(),
            LeaveTypeId = leaveType.Id,
            LeaveType = leaveType,
            VersionNumber = versionNumber,
            Name = leaveType.Name,
            NormalizedName = leaveType.NormalizedName,
            Description = leaveType.Description,
            IsPaid = leaveType.IsPaid,
            IsActive = leaveType.IsActive,
            ChangeReason = reason,
            CreatedAtUtc = createdAtUtc,
            CreatedByUserId = actorUserId
        };

        _db.LeaveTypePolicyVersions.Add(revision);

        return revision;
    }
}
