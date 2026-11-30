using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Leave;

public sealed partial class LeaveTypeService
{
    // API-036
    public Task<LeaveServiceResult<LeaveTypeChangeResponse>>
        CreateLeaveTypeAsync(
            Guid actorUserId,
            CreateLeaveTypeRequest request,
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

                if (request is null)
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "REQUEST_REQUIRED",
                            "A leave type request is required.");
                }

                if (!LeaveTypeValidation.TryNormalizeName(
                        request.Name,
                        out var name,
                        out var normalizedName))
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_LEAVE_TYPE_NAME",
                            "A valid leave type name is required.");
                }

                if (!LeaveTypeValidation.TryNormalizeDescription(
                        request.Description,
                        out var description))
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "INVALID_LEAVE_TYPE_DESCRIPTION",
                            "Description cannot exceed 500 characters.");
                }

                if (!request.IsPaid.HasValue)
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.ValidationError,
                            "LEAVE_PAYMENT_TYPE_REQUIRED",
                            "Paid or unpaid leave must be selected.");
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

                var duplicate =
                    await _db.LeaveTypes
                        .AsNoTracking()
                        .AnyAsync(
                            x => x.NormalizedName ==
                                normalizedName,
                            ct);

                if (duplicate)
                {
                    return LeaveServiceResult<
                        LeaveTypeChangeResponse>.Fail(
                            LeaveResultStatus.Conflict,
                            "LEAVE_TYPE_NAME_EXISTS",
                            "A leave type with this name already exists.");
                }

                var now = DateTime.UtcNow;

                var leaveType = new LeaveType
                {
                    Id = Guid.NewGuid(),
                    Name = name,
                    NormalizedName = normalizedName,
                    Description = description,
                    IsPaid = request.IsPaid.Value,
                    IsActive = true,
                    CreatedAtUtc = now,
                    CreatedByUserId = actorUserId
                };

                _db.LeaveTypes.Add(leaveType);

                var revisions =
                    new LeaveTypePolicyRevision(_db);

                var revision = revisions.StageRevision(
                    leaveType,
                    1,
                    actorUserId,
                    changeReason,
                    now);

                _auditEvents.StageCreated(
                    actorUserId,
                    revision);

                await _db.SaveChangesAsync(ct);

                var response =
                    LeaveTypeResponseMapper.ToResponse(
                        leaveType,
                        revision);

                return LeaveServiceResult<
                    LeaveTypeChangeResponse>.Ok(
                        new LeaveTypeChangeResponse(
                            response,
                            0,
                            Array.Empty<
                                LeaveTypeAffectedRequestResponse>(),
                            Array.Empty<string>()));
            },
            cancellationToken);
    }
}
