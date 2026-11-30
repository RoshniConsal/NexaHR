using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;

namespace NexaHR.Infrastructure.Services.Leave;

public sealed partial class LeaveTypeService
{
    // API-037
    public Task<LeaveServiceResult<LeaveTypeChangeResponse>>
        UpdateLeaveTypeAsync(
            Guid actorUserId,
            Guid leaveTypeId,
            UpdateLeaveTypeRequest request,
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
                            "A valid leave type update request is required.");
                }

                if (!LeaveTypeValidation.TryNormalizeChangeReason(
                        request.ChangeReason,
                        out var changeReason))
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_CHANGE_REASON",
                            "A valid change reason is required.");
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

                if (!LeaveTypeValidation.IsValidDescriptionUpdate(
                        request.Description,
                        request.ClearDescription))
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_DESCRIPTION_UPDATE",
                            "Description and ClearDescription cannot be supplied together.");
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
                            "LEAVE_TYPE_ARCHIVED",
                            "Archived leave types cannot be updated.");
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

                var name = leaveType.Name;
                var normalizedName = leaveType.NormalizedName;
                var description = leaveType.Description;
                var isPaid = request.IsPaid ?? leaveType.IsPaid;

                if (request.Name is not null &&
                    !LeaveTypeValidation.TryNormalizeName(
                        request.Name,
                        out name,
                        out normalizedName))
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_LEAVE_TYPE_NAME",
                            "A valid leave type name is required.");
                }

                if (request.ClearDescription)
                {
                    description = null;
                }
                else if (request.Description is not null &&
                    !LeaveTypeValidation.TryNormalizeDescription(
                        request.Description,
                        out description))
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_LEAVE_TYPE_DESCRIPTION",
                            "Description cannot exceed 500 characters.");
                }

                if (name == leaveType.Name &&
                    normalizedName == leaveType.NormalizedName &&
                    description == leaveType.Description &&
                    isPaid == leaveType.IsPaid)
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "NO_LEAVE_TYPE_CHANGES",
                            "No leave type changes were supplied.");
                }

                var duplicate = await _db.LeaveTypes
                    .AsNoTracking()
                    .AnyAsync(
                        x => x.Id != leaveTypeId &&
                             x.NormalizedName == normalizedName,
                        ct);

                if (duplicate)
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.Conflict,
                            "LEAVE_TYPE_NAME_EXISTS",
                            "A leave type with this name already exists.");
                }

                if (isPaid != leaveType.IsPaid)
                {
                    var hasEntitlements =
                        await _db.LeaveEntitlements
                            .AsNoTracking()
                            .AnyAsync(
                                x => x.LeaveTypeId == leaveTypeId,
                                ct);

                    var hasRequests =
                        await _db.LeaveRequests
                            .AsNoTracking()
                            .AnyAsync(
                                x => x.LeaveTypeId == leaveTypeId,
                                ct);

                    if (hasEntitlements || hasRequests)
                    {
                        return LeaveServiceResult<
                            LeaveTypeChangeResponse>.Fail(
                                LeaveResultStatus.Conflict,
                                "LEAVE_PAYMENT_TYPE_IN_USE",
                                "Create a new leave type instead of changing the payment classification of an existing used type.");
                    }
                }

                var now = DateTime.UtcNow;

                leaveType.Name = name;
                leaveType.NormalizedName = normalizedName;
                leaveType.Description = description;
                leaveType.IsPaid = isPaid;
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
                    "Leave type policy version changed.",
                    now,
                    ct);

                _auditEvents.StageUpdated(
                    actorUserId,
                    revision);

                await _db.SaveChangesAsync(ct);

                var response =
                    LeaveTypeResponseMapper.ToResponse(
                        leaveType,
                        revision);

                var warnings = affected.Count > 0
                    ? new[]
                    {
                        "Affected pending leave requests require revalidation before approval."
                    }
                    : Array.Empty<string>();

                return LeaveServiceResult<
                    LeaveTypeChangeResponse>.Ok(
                        new LeaveTypeChangeResponse(
                            response,
                            affected.Count,
                            affected,
                            warnings));
            },
            cancellationToken);
    }
}
