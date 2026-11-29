using NexaHR.Application.DTOs.Leave;

namespace NexaHR.Application.Interfaces.Leave;

public interface ILeaveEntitlementService
{
    // API-039
    Task<LeaveServiceResult<
        IReadOnlyList<LeaveEntitlementResponse>>>
        GetEntitlementsAsync(
            Guid actorUserId,
            LeaveEntitlementQuery query,
            CancellationToken cancellationToken = default);

    // API-040
    Task<LeaveServiceResult<
        LeaveEntitlementChangeResponse>>
        SetOpeningAllowanceAsync(
            Guid actorUserId,
            Guid employeeId,
            int year,
            Guid leaveTypeId,
            SetLeaveEntitlementRequest request,
            CancellationToken cancellationToken = default);

    // API-041
    Task<LeaveServiceResult<
        LeaveEntitlementChangeResponse>>
        AdjustBalanceAsync(
            Guid actorUserId,
            Guid employeeId,
            int year,
            Guid leaveTypeId,
            AdjustLeaveEntitlementRequest request,
            CancellationToken cancellationToken = default);

    // API-042
    Task<LeaveServiceResult<
        EmployeeLeaveBalancesResponse>>
        GetEmployeeBalancesAsync(
            Guid actorUserId,
            Guid employeeId,
            LeaveBalanceQuery query,
            CancellationToken cancellationToken = default);

    // API-043
    Task<LeaveServiceResult<
        LeaveLedgerPageResponse>>
        GetEmployeeLedgerAsync(
            Guid actorUserId,
            Guid employeeId,
            LeaveLedgerQuery query,
            CancellationToken cancellationToken = default);
}
