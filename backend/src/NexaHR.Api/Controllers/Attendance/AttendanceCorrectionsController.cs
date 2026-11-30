using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.AttendanceCorrections;
using NexaHR.Application.Interfaces.AttendanceCorrections;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Attendance;

[ApiController]
[Route("api/v1/attendance-corrections")]
[Authorize(Roles =
    AppRoles.Employee + "," +
    AppRoles.HRManager + "," +
    AppRoles.CEO)]
[Tags("Attendance Corrections")]
public sealed class AttendanceCorrectionsController
    : ControllerBase
{
    private readonly IAttendanceCorrectionService _service;

    public AttendanceCorrectionsController(
        IAttendanceCorrectionService service)
    {
        _service = service;
    }

    // API-122
    [HttpGet]
    [ProducesResponseType(
        typeof(AttendanceCorrectionPageResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> GetCorrections(
        [FromQuery] AttendanceCorrectionQuery query,
        CancellationToken cancellationToken)
    {
        if (!AttendanceHttpResult.TryGetActor(
                User,
                out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.GetCorrectionsAsync(
            actorUserId,
            query,
            cancellationToken);

        return AttendanceHttpResult.Map(this, result);
    }

    // API-123
    [HttpPost]
    [Authorize(Roles =
        AppRoles.Employee + "," + AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(AttendanceCorrectionDetailResponse), 201)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> CreateCorrection(
        [FromBody] CreateAttendanceCorrectionRequest request,
        CancellationToken cancellationToken)
    {
        if (!AttendanceHttpResult.TryGetActor(
                User,
                out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.CreateCorrectionAsync(
            actorUserId,
            request,
            cancellationToken);

        if (!result.IsSuccess)
        {
            return AttendanceHttpResult.Map(this, result);
        }

        var response = result.Data!;

        return CreatedAtAction(
            nameof(GetCorrectionById),
            new
            {
                correctionId = response.Request.Id
            },
            response);
    }

    // API-124
    [HttpGet("{correctionId:guid}")]
    [ProducesResponseType(
        typeof(AttendanceCorrectionDetailResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> GetCorrectionById(
        Guid correctionId,
        CancellationToken cancellationToken)
    {
        if (!AttendanceHttpResult.TryGetActor(
                User,
                out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.GetCorrectionByIdAsync(
            actorUserId,
            correctionId,
            cancellationToken);

        return AttendanceHttpResult.Map(this, result);
    }

    // API-125
    [HttpPost("{correctionId:guid}/decisions")]
    [Authorize(Roles =
        AppRoles.HRManager + "," + AppRoles.CEO)]
    [ProducesResponseType(
        typeof(AttendanceCorrectionDetailResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> DecideCorrection(
        Guid correctionId,
        [FromBody] AttendanceCorrectionDecisionRequest request,
        CancellationToken cancellationToken)
    {
        if (!AttendanceHttpResult.TryGetActor(
                User,
                out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.DecideCorrectionAsync(
            actorUserId,
            correctionId,
            request,
            cancellationToken);

        return AttendanceHttpResult.Map(this, result);
    }
}
