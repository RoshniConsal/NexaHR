using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Leave;

public sealed partial class LeaveTypeService
{
    // API-038
    public Task<LeaveServiceResult<LeaveTypeChangeResponse>>
        ArchiveLeaveTypeAsync(
            Guid actorUserId,
            Guid leaveTypeId,
            ArchiveLeaveTypeRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<LeaveTypeChangeResponse>(
            async ct =>
            {
                var authorization =
                    await _authorization.AuthorizeAsync(
                        actorUserId,
                        new[] { AppRoles.HRManager },
                        ct);

                if (!authorization.IsSuccess)
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            authorization.Status,
                            authorization.ErrorCode!,
                            authorization.Message!);
                }

                if (request is null ||
                    leaveTypeId == Guid.Empty)
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_REQUEST",
                            "A valid archive request is required.");
                }

                if (!LeaveTypeValidation.TryNormalizeChangeReason(
                        request.ChangeReason,
                        out var changeReason))
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_CHANGE_REASON",
                            "A valid archive reason is required.");
                }

                if (!LeaveTypeValidation.TryDecodeRowVersion(
                        request.RowVersion,
                        out var expectedRowVersion))
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_ROW_VERSION",
                            "A valid RowVersion is required.");
                }

                var leaveType = await _db.LeaveTypes
                    .SingleOrDefaultAsync(
                        x => x.Id == leaveTypeId,
                        ct);

                if (leaveType is null)
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.NotFound,
                            "LEAVE_TYPE_NOT_FOUND",
                            "Leave type was not found.");
                }

                if (!LeaveTypeValidation.MatchesRowVersion(
                        leaveType.RowVersion,
                        expectedRowVersion))
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.Conflict,
                            "STALE_LEAVE_TYPE_VERSION",
                            "The leave type has changed. Reload and retry.");
                }

                if (!leaveType.IsActive)
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.Conflict,
                            "LEAVE_TYPE_ALREADY_ARCHIVED",
                            "The leave type is already archived.");
                }

                var revisions =
                    new LeaveTypePolicyRevision(_db);

                var latest = await revisions.GetLatestAsync(
                    leaveTypeId,
                    ct);

                if (latest is null ||
                    !LeaveTypeResponseMapper.IsConsistent(
                        leaveType,
                        latest))
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.Conflict,
                            "LEAVE_TYPE_POLICY_INCONSISTENT",
                            "Leave type policy history requires review.");
                }

                if (latest.VersionNumber == int.MaxValue)
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.Conflict,
                            "POLICY_VERSION_LIMIT",
                            "The policy version limit has been reached.");
                }

                var now = DateTime.UtcNow;

                // Archive only. Never delete historical data.
                leaveType.IsActive = false;
                leaveType.UpdatedAtUtc = now;
                leaveType.UpdatedByUserId = actorUserId;

                var revision = revisions.StageRevision(
                    leaveType,
                    latest.VersionNumber + 1,
                    actorUserId,
                    changeReason,
                    now);

                var impact =
                    new LeaveTypePendingRequestImpact(_db);

                var affected = await impact.StageAsync(
                    leaveTypeId,
                    actorUserId,
                    "The leave type has been archived.",
                    now,
                    ct);

                _auditEvents.StageArchived(
                    actorUserId,
                    revision);

                await _db.SaveChangesAsync(ct);

                var response =
                    LeaveTypeResponseMapper.ToResponse(
                        leaveType,
                        revision);

                var warnings = new List<string>
                {
                    "Historical leave records and existing balances are preserved."
                };

                if (affected.Count > 0)
                {
                    warnings.Add(
                        "Affected pending requests require explicit review before any approval.");
                }

                return LeaveServiceResult<
                    LeaveTypeChangeResponse>.Ok(
                        new LeaveTypeChangeResponse(
                            response,
                            affected.Count,
                            affected,
                            warnings.AsReadOnly()));
            },
            cancellationToken);
    }
}
