using NexaHR.Application.DTOs.Leave;

namespace NexaHR.Application.Interfaces.Leave;

public interface ILeaveTypeService
{
    // API-035
    Task<LeaveServiceResult<IReadOnlyList<LeaveTypeResponse>>>
        GetLeaveTypesAsync(
            Guid actorUserId,
            bool includeArchived = false,
            CancellationToken cancellationToken = default,
            Guid? approvalRequestId = null);

    // API-036
    Task<LeaveServiceResult<LeaveTypeChangeResponse>>
        CreateLeaveTypeAsync(
            Guid actorUserId,
            CreateLeaveTypeRequest request,
            CancellationToken cancellationToken = default);

    // API-037
    Task<LeaveServiceResult<LeaveTypeChangeResponse>>
        UpdateLeaveTypeAsync(
            Guid actorUserId,
            Guid leaveTypeId,
            UpdateLeaveTypeRequest request,
            CancellationToken cancellationToken = default);

    // API-038
    Task<LeaveServiceResult<LeaveTypeChangeResponse>>
        ArchiveLeaveTypeAsync(
            Guid actorUserId,
            Guid leaveTypeId,
            ArchiveLeaveTypeRequest request,
            CancellationToken cancellationToken = default);
}
