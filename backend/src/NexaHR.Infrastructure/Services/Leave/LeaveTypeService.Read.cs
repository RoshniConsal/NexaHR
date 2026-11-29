using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Leave;

public sealed partial class LeaveTypeService : ILeaveTypeService
{
    private readonly NexaHRDbContext _db;
    private readonly LeaveAuthorization _authorization;
    private readonly LeaveTransactionExecutor _transactions;
    private readonly LeaveTypeAuditEvents _auditEvents;

    public LeaveTypeService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IAuditWriter audit)
    {
        _db = db;
        _authorization = new LeaveAuthorization(users);
        _transactions = new LeaveTransactionExecutor(db);
        _auditEvents = new LeaveTypeAuditEvents(audit);
    }

    // API-035
    public Task<LeaveServiceResult<IReadOnlyList<LeaveTypeResponse>>>
        GetLeaveTypesAsync(
            Guid actorUserId,
            bool includeArchived = false,
            CancellationToken cancellationToken = default,
            Guid? approvalRequestId = null)
    {
        return _transactions.ExecuteAsync<
            IReadOnlyList<LeaveTypeResponse>>(
            async ct =>
            {
                var authorization =
                    await _authorization.AuthorizeAsync(
                        actorUserId,
                        new[]
                        {
                            AppRoles.HRManager,
                            AppRoles.Employee,
                            AppRoles.CEO
                        },
                        ct);

                if (!authorization.IsSuccess)
                {
                    return LeaveServiceResult<
                        IReadOnlyList<LeaveTypeResponse>>.Fail(
                            authorization.Status,
                            authorization.ErrorCode!,
                            authorization.Message!);
                }

                var role = authorization.Data!;

                if (includeArchived &&
                    role != AppRoles.HRManager)
                {
                    return LeaveServiceResult<
                        IReadOnlyList<LeaveTypeResponse>>.Fail(
                            LeaveResultStatus.Forbidden,
                            "ARCHIVED_LEAVE_TYPES_FORBIDDEN",
                            "Only HR managers may view archived leave types.");
                }

                if (role == AppRoles.Employee)
                {
                    var hasActiveProfile =
                        await _db.Employees
                            .AsNoTracking()
                            .AnyAsync(
                                employee =>
                                    employee.UserId == actorUserId &&
                                    employee.IsActive,
                                ct);

                    if (!hasActiveProfile)
                    {
                        return LeaveServiceResult<
                            IReadOnlyList<LeaveTypeResponse>>.Fail(
                                LeaveResultStatus.Forbidden,
                                "EMPLOYEE_PROFILE_REQUIRED",
                                "An active employee profile is required.");
                    }
                }

                Guid? permittedLeaveTypeId = null;

                if (role == AppRoles.CEO)
                {
                    if (approvalRequestId.HasValue &&
                        approvalRequestId.Value != Guid.Empty)
                    {
                        permittedLeaveTypeId =
                            await _db.LeaveRequests
                                .AsNoTracking()
                                .Where(request =>
                                    request.Id ==
                                        approvalRequestId.Value &&
                                    request.Status ==
                                        LeaveStatuses.Pending &&
                                    request.RequesterRole ==
                                        AppRoles.HRManager &&
                                    request.RequiredApproverRole ==
                                        AppRoles.CEO &&
                                    request.CreatedByUserId !=
                                        actorUserId &&
                                    request.Employee.UserId !=
                                        actorUserId &&
                                    request.Employee.IsActive)
                                .Select(request =>
                                    (Guid?)request.LeaveTypeId)
                                .SingleOrDefaultAsync(ct);
                    }

                    if (!permittedLeaveTypeId.HasValue)
                    {
                        return LeaveServiceResult<
                            IReadOnlyList<LeaveTypeResponse>>.Fail(
                                LeaveResultStatus.Forbidden,
                                "CEO_APPROVAL_CONTEXT_REQUIRED",
                                "A permitted pending HR leave request is required.");
                    }
                }

                var query = _db.LeaveTypes.AsNoTracking();

                if (permittedLeaveTypeId.HasValue)
                {
                    query = query.Where(x =>
                        x.Id == permittedLeaveTypeId.Value);
                }

                if (!includeArchived)
                {
                    query = query.Where(x => x.IsActive);
                }

                var leaveTypes = await query
                    .OrderBy(x => x.Name)
                    .ThenBy(x => x.Id)
                    .ToListAsync(ct);

                var leaveTypeIds = leaveTypes
                    .Select(x => x.Id)
                    .ToArray();

                var policies =
                    await _db.LeaveTypePolicyVersions
                        .AsNoTracking()
                        .Where(x =>
                            leaveTypeIds.Contains(x.LeaveTypeId))
                        .Where(x =>
                            !_db.LeaveTypePolicyVersions.Any(
                                newer =>
                                    newer.LeaveTypeId ==
                                        x.LeaveTypeId &&
                                    newer.VersionNumber >
                                        x.VersionNumber))
                        .ToListAsync(ct);

                var latestPolicies = policies
                    .ToDictionary(x => x.LeaveTypeId);

                var responses =
                    new List<LeaveTypeResponse>(
                        leaveTypes.Count);

                foreach (var leaveType in leaveTypes)
                {
                    if (!latestPolicies.TryGetValue(
                            leaveType.Id,
                            out var policy) ||
                        !LeaveTypeResponseMapper.IsConsistent(
                            leaveType,
                            policy))
                    {
                        return LeaveServiceResult<
                            IReadOnlyList<LeaveTypeResponse>>.Fail(
                                LeaveResultStatus.Conflict,
                                "LEAVE_TYPE_POLICY_INCONSISTENT",
                                "Leave type policy history requires review.");
                    }

                    responses.Add(
                        LeaveTypeResponseMapper.ToResponse(
                            leaveType,
                            policy));
                }

                return LeaveServiceResult<
                    IReadOnlyList<LeaveTypeResponse>>.Ok(
                        responses.AsReadOnly());
            },
            cancellationToken);
    }
}
