using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Attendance;
using NexaHR.Application.Interfaces.Attendance;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Attendance;

[ApiController]
[Route("api/v1/team")]
[Authorize(Roles = AppRoles.HRManager)]
[Tags("Attendance")]
public sealed class TeamTodayController : ControllerBase
{
    private readonly IAttendanceService _service;

    public TeamTodayController(
        IAttendanceService service)
    {
        _service = service;
    }

    // API-121
    [HttpGet("today")]
    [ProducesResponseType(typeof(TeamTodayResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> GetToday(
        [FromQuery] TeamTodayQuery query,
        CancellationToken cancellationToken)
    {
        if (!AttendanceHttpResult.TryGetActor(
                User,
                out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.GetTeamTodayAsync(
            actorUserId,
            query,
            cancellationToken);

        return AttendanceHttpResult.Map(this, result);
    }
}
