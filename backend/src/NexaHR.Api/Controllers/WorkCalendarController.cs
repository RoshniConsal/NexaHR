using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Calendar;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/work-calendar")]
[Tags("Work Calendar")]
public sealed class WorkCalendarController : ControllerBase
{
    private readonly IWorkCalendarService _service;

    public WorkCalendarController(
        IWorkCalendarService service)
    {
        _service = service;
    }

    private Guid ActorUserId =>
        Guid.TryParse(
            User.FindFirstValue(ClaimTypes.NameIdentifier),
            out var id)
            ? id
            : Guid.Empty;

    // API-027
    [HttpGet]
    [Authorize(Roles =
        AppRoles.HRManager + "," +
        AppRoles.Employee + "," +
        AppRoles.CEO)]
    [ProducesResponseType(
        typeof(WorkCalendarResponse), 200)]
    public async Task<IActionResult> GetCalendar(
        [FromQuery] DateOnly? businessDate,
        CancellationToken cancellationToken)
    {
        if (ActorUserId == Guid.Empty)
            return Unauthorized();

        var result =
            await _service.GetEffectiveCalendarAsync(
                ActorUserId,
                businessDate,
                cancellationToken);

        return CalendarHttpResult.Map(result);
    }

    // API-028
    [HttpPut]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(CalendarChangeResponse), 200)]
    public async Task<IActionResult> UpdateCalendar(
        [FromBody] UpdateWorkCalendarRequest request,
        CancellationToken cancellationToken)
    {
        if (ActorUserId == Guid.Empty)
            return Unauthorized();

        var result =
            await _service.UpdateCalendarAsync(
                ActorUserId,
                request,
                cancellationToken);

        return CalendarHttpResult.Map(result);
    }

    // API-029
    [HttpGet("versions")]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(IReadOnlyList<CalendarPolicyVersionResponse>),
        200)]
    public async Task<IActionResult> GetVersions(
        CancellationToken cancellationToken)
    {
        if (ActorUserId == Guid.Empty)
            return Unauthorized();

        var result =
            await _service.GetVersionsAsync(
                ActorUserId,
                cancellationToken);

        return CalendarHttpResult.Map(result);
    }

    // API-030
    [HttpPost("impact-preview")]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(CalendarImpactPreviewResponse), 200)]
    public async Task<IActionResult> PreviewImpact(
        [FromBody] CalendarImpactPreviewRequest request,
        CancellationToken cancellationToken)
    {
        if (ActorUserId == Guid.Empty)
            return Unauthorized();

        var result =
            await _service.PreviewImpactAsync(
                ActorUserId,
                request,
                cancellationToken);

        return CalendarHttpResult.Map(result);
    }
}
