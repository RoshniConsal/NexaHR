using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Calendar;
using NexaHR.Application.Interfaces.Calendar;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/holidays")]
[Tags("Holidays")]
public sealed class HolidaysController : ControllerBase
{
    private readonly IHolidayService _service;

    public HolidaysController(
        IHolidayService service)
    {
        _service = service;
    }

    private Guid ActorUserId =>
        Guid.TryParse(
            User.FindFirstValue(ClaimTypes.NameIdentifier),
            out var id)
            ? id
            : Guid.Empty;

    // API-031
    [HttpGet]
    [Authorize(Roles =
        AppRoles.HRManager + "," +
        AppRoles.Employee)]
    [ProducesResponseType(
        typeof(IReadOnlyList<HolidayResponse>), 200)]
    public async Task<IActionResult> GetHolidays(
        [FromQuery] int year,
        CancellationToken cancellationToken)
    {
        if (ActorUserId == Guid.Empty)
            return Unauthorized();

        var result =
            await _service.GetHolidaysAsync(
                ActorUserId,
                year,
                cancellationToken);

        return CalendarHttpResult.Map(result);
    }

    // API-032
    [HttpPost]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(CalendarChangeResponse), 201)]
    public async Task<IActionResult> CreateHoliday(
        [FromBody] CreateHolidayRequest request,
        CancellationToken cancellationToken)
    {
        if (ActorUserId == Guid.Empty)
            return Unauthorized();

        var result =
            await _service.CreateHolidayAsync(
                ActorUserId,
                request,
                cancellationToken);

        return CalendarHttpResult.Map(result, 201);
    }

    // API-033
    [HttpPatch("{holidayId:guid}")]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(CalendarChangeResponse), 200)]
    public async Task<IActionResult> UpdateHoliday(
        [FromRoute] Guid holidayId,
        [FromBody] UpdateHolidayRequest request,
        CancellationToken cancellationToken)
    {
        if (ActorUserId == Guid.Empty)
            return Unauthorized();

        var result =
            await _service.UpdateHolidayAsync(
                ActorUserId,
                holidayId,
                request,
                cancellationToken);

        return CalendarHttpResult.Map(result);
    }

    // API-034
    [HttpDelete("{holidayId:guid}")]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(CalendarChangeResponse), 200)]
    public async Task<IActionResult> DeleteHoliday(
        [FromRoute] Guid holidayId,
        [FromBody] DeleteHolidayRequest request,
        CancellationToken cancellationToken)
    {
        if (ActorUserId == Guid.Empty)
            return Unauthorized();

        var result =
            await _service.DeleteHolidayAsync(
                ActorUserId,
                holidayId,
                request,
                cancellationToken);

        return CalendarHttpResult.Map(result);
    }
}
