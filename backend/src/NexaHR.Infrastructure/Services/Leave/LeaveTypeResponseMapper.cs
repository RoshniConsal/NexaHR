using NexaHR.Application.DTOs.Leave;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Leave;

internal static class LeaveTypeResponseMapper
{
    internal static bool IsConsistent(
        LeaveType leaveType,
        LeaveTypePolicyVersion policy)
    {
        return policy.LeaveTypeId == leaveType.Id &&
               policy.VersionNumber > 0 &&
               policy.Name == leaveType.Name &&
               policy.NormalizedName == leaveType.NormalizedName &&
               policy.Description == leaveType.Description &&
               policy.IsPaid == leaveType.IsPaid &&
               policy.IsActive == leaveType.IsActive &&
               leaveType.RowVersion.Length == 8;
    }

    internal static LeaveTypeResponse ToResponse(
        LeaveType leaveType,
        LeaveTypePolicyVersion policy)
    {
        if (!IsConsistent(leaveType, policy))
        {
            throw new InvalidOperationException(
                "Leave type policy history is inconsistent.");
        }

        return new LeaveTypeResponse(
            leaveType.Id,
            leaveType.Name,
            leaveType.Description,
            leaveType.IsPaid,
            leaveType.IsActive,
            policy.Id,
            policy.VersionNumber,
            DateTime.SpecifyKind(
                policy.CreatedAtUtc,
                DateTimeKind.Utc),
            Convert.ToBase64String(
                leaveType.RowVersion));
    }
}
