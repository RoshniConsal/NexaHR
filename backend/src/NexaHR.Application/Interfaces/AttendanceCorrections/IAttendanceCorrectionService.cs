using NexaHR.Application.DTOs.AttendanceCorrections;
using NexaHR.Application.Interfaces.Attendance;

namespace NexaHR.Application.Interfaces.AttendanceCorrections;

public interface IAttendanceCorrectionService
{
    Task<AttendanceServiceResult<AttendanceCorrectionPageResponse>>
        GetCorrectionsAsync(
            Guid actorUserId,
            AttendanceCorrectionQuery query,
            CancellationToken cancellationToken = default);

    Task<AttendanceServiceResult<AttendanceCorrectionDetailResponse>>
        CreateCorrectionAsync(
            Guid actorUserId,
            CreateAttendanceCorrectionRequest request,
            CancellationToken cancellationToken = default);

    Task<AttendanceServiceResult<AttendanceCorrectionDetailResponse>>
        GetCorrectionByIdAsync(
            Guid actorUserId,
            Guid correctionId,
            CancellationToken cancellationToken = default);

    Task<AttendanceServiceResult<AttendanceCorrectionDetailResponse>>
        DecideCorrectionAsync(
            Guid actorUserId,
            Guid correctionId,
            AttendanceCorrectionDecisionRequest request,
            CancellationToken cancellationToken = default);
}
