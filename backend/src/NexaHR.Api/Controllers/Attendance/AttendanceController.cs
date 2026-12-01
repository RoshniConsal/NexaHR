using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Attendance;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Attendance;

[ApiController]
[Route("api/v1/attendance")]
[Authorize(Roles =
    AppRoles.Employee + "," + AppRoles.HRManager)]
[Tags("Attendance")]
public sealed class AttendanceController : ControllerBase
{
    private readonly IAttendanceService _service;

    public AttendanceController(
        IAttendanceService service)
    {
        _service = service;
    }

    // API-117
    [HttpPost("clock-in")]
    [ProducesResponseType(typeof(AttendanceSessionResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> ClockIn(
        [FromBody] ClockInRequest request,
        CancellationToken cancellationToken)
    {
        if (!AttendanceHttpResult.TryGetActor(
                User,
                out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.ClockInAsync(
            actorUserId,
            request,
            cancellationToken);

        return AttendanceHttpResult.Map(this, result);
    }

    // API-118
    [HttpPost("clock-out")]
    [ProducesResponseType(typeof(AttendanceSessionResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> ClockOut(
        [FromBody] ClockOutRequest request,
        CancellationToken cancellationToken)
    {
        if (!AttendanceHttpResult.TryGetActor(
                User,
                out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.ClockOutAsync(
            actorUserId,
            request,
            cancellationToken);

        return AttendanceHttpResult.Map(this, result);
    }

    // API-119
    [HttpGet]
    [ProducesResponseType(typeof(AttendancePageResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> GetAttendance(
        [FromQuery] AttendanceQuery query,
        CancellationToken cancellationToken)
    {
        if (!AttendanceHttpResult.TryGetActor(
                User,
                out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.GetAttendanceAsync(
            actorUserId,
            query,
            cancellationToken);

        return AttendanceHttpResult.Map(this, result);
    }

    // API-120
    [HttpGet("{attendanceId:guid}")]
    [ProducesResponseType(typeof(AttendanceSessionResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> GetAttendanceById(
        Guid attendanceId,
        CancellationToken cancellationToken)
    {
        if (!AttendanceHttpResult.TryGetActor(
                User,
                out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.GetAttendanceByIdAsync(
            actorUserId,
            attendanceId,
            cancellationToken);

        return AttendanceHttpResult.Map(this, result);
    }
}
