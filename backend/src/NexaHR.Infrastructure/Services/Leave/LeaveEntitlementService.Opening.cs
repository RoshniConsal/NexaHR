using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Identity;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Leave;

public sealed partial class LeaveEntitlementService
    : ILeaveEntitlementService
{
    private readonly NexaHRDbContext _db;

    private readonly LeaveEntitlementAccess _access;

    private readonly LeaveTransactionExecutor _transactions;

    private readonly LeaveEntitlementAuditEvents _auditEvents;

    public LeaveEntitlementService(
        NexaHRDbContext db,
        UserManager<ApplicationUser> users,
        IAuditWriter audit)
    {
        _db = db;

        _access = new LeaveEntitlementAccess(
            db,
            users);

        _transactions =
            new LeaveTransactionExecutor(db);

        _auditEvents =
            new LeaveEntitlementAuditEvents(audit);
    }

    // API-040
    public Task<LeaveServiceResult<
        LeaveEntitlementChangeResponse>>
        SetOpeningAllowanceAsync(
            Guid actorUserId,
            Guid employeeId,
            int year,
            Guid leaveTypeId,
            SetLeaveEntitlementRequest request,
            CancellationToken cancellationToken = default)
    {
        return _transactions.ExecuteAsync<
            LeaveEntitlementChangeResponse>(
            async ct =>
            {
                var authorization =
                    await _access.AuthorizeWriteAsync(
                        actorUserId,
                        ct);

                if (!authorization.IsSuccess)
                {
                    return FailOpening(
                        authorization.Status,
                        authorization.ErrorCode!,
                        authorization.Message!);
                }

                if (request is null ||
                    !LeaveEntitlementValidation
                        .IsValidIdentity(employeeId) ||
                    !LeaveEntitlementValidation
                        .IsValidIdentity(leaveTypeId) ||
                    !LeaveEntitlementValidation
                        .IsValidYear(year) ||
                    !LeaveEntitlementValidation
                        .IsValidOpeningAllowance(
                            request.OpeningAllowanceDays) ||
                    !LeaveEntitlementValidation
                        .TryNormalizeReason(
                            request.Reason,
                            out var reason))
                {
                    return FailOpening(
                        LeaveResultStatus.ValidationError,
                        "INVALID_OPENING_ALLOWANCE",
                        "Valid employee, leave type, year, allowance and reason are required.");
                }

                var employee =
                    await _db.Employees
                        .AsNoTracking()
                        .SingleOrDefaultAsync(
                            x => x.Id == employeeId,
                            ct);

                if (employee is null)
                {
                    return FailOpening(
                        LeaveResultStatus.NotFound,
                        "EMPLOYEE_NOT_FOUND",
                        "The employee was not found.");
                }

                if (!employee.IsActive)
                {
                    return FailOpening(
                        LeaveResultStatus.Conflict,
                        "EMPLOYEE_INACTIVE",
                        "Opening allowance requires an active employee.");
                }

                if (year < employee.JoiningDate.Year)
                {
                    return FailOpening(
                        LeaveResultStatus.ValidationError,
                        "LEAVE_YEAR_BEFORE_EMPLOYMENT",
                        "Leave allowance cannot precede the employee joining year.");
                }

                var leaveType =
                    await _db.LeaveTypes
                        .AsNoTracking()
                        .SingleOrDefaultAsync(
                            x => x.Id == leaveTypeId,
                            ct);

                if (leaveType is null)
                {
                    return FailOpening(
                        LeaveResultStatus.NotFound,
                        "LEAVE_TYPE_NOT_FOUND",
                        "The leave type was not found.");
                }

                if (!leaveType.IsActive)
                {
                    return FailOpening(
                        LeaveResultStatus.Conflict,
                        "LEAVE_TYPE_ARCHIVED",
                        "Opening allowance requires an active leave type.");
                }

                if (!leaveType.IsPaid)
                {
                    return FailOpening(
                        LeaveResultStatus.ValidationError,
                        "UNPAID_LEAVE_ENTITLEMENT_NOT_ALLOWED",
                        "Unpaid leave does not require a paid leave entitlement.");
                }

                var latestPolicy =
                    await _db.LeaveTypePolicyVersions
                        .AsNoTracking()
                        .Where(x =>
                            x.LeaveTypeId == leaveTypeId)
                        .OrderByDescending(x =>
                            x.VersionNumber)
                        .FirstOrDefaultAsync(ct);

                if (latestPolicy is null ||
                    !LeaveTypeResponseMapper.IsConsistent(
                        leaveType,
                        latestPolicy))
                {
                    return FailOpening(
                        LeaveResultStatus.Conflict,
                        "LEAVE_TYPE_POLICY_INCONSISTENT",
                        "Leave type policy history requires review.");
                }

                var existing =
                    await _db.LeaveEntitlements
                        .AsNoTracking()
                        .AnyAsync(
                            x =>
                                x.EmployeeId == employeeId &&
                                x.LeaveTypeId == leaveTypeId &&
                                x.LeaveYear == year,
                            ct);

                if (existing)
                {
                    return FailOpening(
                        LeaveResultStatus.Conflict,
                        "LEAVE_ENTITLEMENT_ALREADY_EXISTS",
                        "Opening allowance already exists. Use a balance adjustment.");
                }

                var allowance =
                    request.OpeningAllowanceDays!.Value;

                var now = DateTime.UtcNow;

                var entitlement = new LeaveEntitlement
                {
                    Id = Guid.NewGuid(),
                    EmployeeId = employeeId,
                    LeaveTypeId = leaveTypeId,
                    LeaveYear = year,
                    OpeningAllowanceDays = allowance,
                    RemainingDays = allowance,
                    CreatedAtUtc = now,
                    CreatedByUserId = actorUserId
                };

                var ledger = new LeaveBalanceLedger
                {
                    Id = Guid.NewGuid(),
                    LeaveEntitlementId = entitlement.Id,
                    EntryType =
                        LeaveLedgerEntryTypes.Opening,
                    DaysDelta = allowance,
                    BalanceBeforeDays = 0,
                    BalanceAfterDays = allowance,
                    Reason = reason,
                    CreatedAtUtc = now,
                    CreatedByUserId = actorUserId
                };

                _db.LeaveEntitlements.Add(entitlement);

                _db.LeaveBalanceLedger.Add(ledger);

                _auditEvents.StageOpening(
                    actorUserId,
                    entitlement,
                    ledger);

                // Entitlement, ledger and audit are saved
                // together inside the executor transaction.

                await _db.SaveChangesAsync(ct);

                return LeaveServiceResult<
                    LeaveEntitlementChangeResponse>.Ok(
                        LeaveEntitlementResponseMapper.ToChange(
                            entitlement,
                            leaveType,
                            ledger));
            },
            cancellationToken);
    }

    private static LeaveServiceResult<
        LeaveEntitlementChangeResponse> FailOpening(
            LeaveResultStatus status,
            string code,
            string message)
    {
        return LeaveServiceResult<
            LeaveEntitlementChangeResponse>.Fail(
                status,
                code,
                message);
    }
}
