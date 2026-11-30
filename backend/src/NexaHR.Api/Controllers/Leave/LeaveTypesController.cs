using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Leave;

[ApiController]
[Route("api/v1/leave-types")]
[Authorize]
[Tags("Leave Types")]
public sealed class LeaveTypesController : ControllerBase
{
    private readonly ILeaveTypeService _service;

    public LeaveTypesController(ILeaveTypeService service)
    {
        _service = service;
    }

    // API-035
    [HttpGet]
    [Authorize(Roles =
        AppRoles.HRManager + "," + AppRoles.Employee + "," + AppRoles.CEO)]
    [ProducesResponseType(
        typeof(IReadOnlyList<LeaveTypeResponse>), 200)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> GetLeaveTypes(
        [FromQuery] bool includeArchived = false,
        [FromQuery] Guid? approvalRequestId = null,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.GetLeaveTypesAsync(
            actorUserId,
            includeArchived,
            cancellationToken,
            approvalRequestId);

        return LeaveHttpResult.Map(result);
    }

    // API-036
    [HttpPost]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(LeaveTypeChangeResponse), 201)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> CreateLeaveType(
        [FromBody] CreateLeaveTypeRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.CreateLeaveTypeAsync(
            actorUserId,
            request,
            cancellationToken);

        return LeaveHttpResult.Map(
            result,
            StatusCodes.Status201Created);
    }

    // API-037
    [HttpPatch("{leaveTypeId:guid}")]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(LeaveTypeChangeResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> UpdateLeaveType(
        Guid leaveTypeId,
        [FromBody] UpdateLeaveTypeRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.UpdateLeaveTypeAsync(
            actorUserId,
            leaveTypeId,
            request,
            cancellationToken);

        return LeaveHttpResult.Map(result);
    }

    // API-038
    [HttpPost("{leaveTypeId:guid}/archive")]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(LeaveTypeChangeResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> ArchiveLeaveType(
        Guid leaveTypeId,
        [FromBody] ArchiveLeaveTypeRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.ArchiveLeaveTypeAsync(
            actorUserId,
            leaveTypeId,
            request,
            cancellationToken);

        return LeaveHttpResult.Map(result);
    }

    private bool TryGetActorId(out Guid actorUserId)
    {
        var value = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        return Guid.TryParse(value, out actorUserId) &&
               actorUserId != Guid.Empty;
    }
}
