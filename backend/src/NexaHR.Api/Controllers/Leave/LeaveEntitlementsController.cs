using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Leave;
using NexaHR.Application.Interfaces.Leave;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Leave;

[ApiController]
[Route("api/v1")]
[Authorize]
[Tags("Leave Entitlements")]
public sealed class LeaveEntitlementsController : ControllerBase
{
    private const string ReadRoles =
        AppRoles.HRManager + "," +
        AppRoles.Employee + "," +
        AppRoles.CEO;

    private readonly ILeaveEntitlementService _service;

    public LeaveEntitlementsController(
        ILeaveEntitlementService service)
    {
        _service = service;
    }

    // API-039
    [HttpGet("leave-entitlements")]
    [Authorize(Roles = ReadRoles)]
    [ProducesResponseType(
        typeof(IReadOnlyList<LeaveEntitlementResponse>), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> GetLeaveEntitlements(
        [FromQuery] LeaveEntitlementQuery query,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result =
            await _service.GetEntitlementsAsync(
                actorUserId,
                query,
                cancellationToken);

        return LeaveHttpResult.Map(result);
    }

    // API-040
    [HttpPut(
        "employees/{employeeId:guid}/leave-entitlements/{year:int}/{leaveTypeId:guid}")]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(LeaveEntitlementChangeResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> SetOpeningAllowance(
        [FromRoute] Guid employeeId,
        [FromRoute] int year,
        [FromRoute] Guid leaveTypeId,
        [FromBody] SetLeaveEntitlementRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result =
            await _service.SetOpeningAllowanceAsync(
                actorUserId,
                employeeId,
                year,
                leaveTypeId,
                request,
                cancellationToken);

        return LeaveHttpResult.Map(result);
    }

    // API-041
    [HttpPost(
        "employees/{employeeId:guid}/leave-entitlements/{year:int}/{leaveTypeId:guid}/adjustments")]
    [Authorize(Roles = AppRoles.HRManager)]
    [ProducesResponseType(
        typeof(LeaveEntitlementChangeResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> AdjustLeaveBalance(
        [FromRoute] Guid employeeId,
        [FromRoute] int year,
        [FromRoute] Guid leaveTypeId,
        [FromBody] AdjustLeaveEntitlementRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result =
            await _service.AdjustBalanceAsync(
                actorUserId,
                employeeId,
                year,
                leaveTypeId,
                request,
                cancellationToken);

        return LeaveHttpResult.Map(result);
    }

    // API-042
    [HttpGet("employees/{employeeId:guid}/leave-balances")]
    [Authorize(Roles = ReadRoles)]
    [ProducesResponseType(
        typeof(EmployeeLeaveBalancesResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> GetEmployeeLeaveBalances(
        [FromRoute] Guid employeeId,
        [FromQuery] LeaveBalanceQuery query,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result =
            await _service.GetEmployeeBalancesAsync(
                actorUserId,
                employeeId,
                query,
                cancellationToken);

        return LeaveHttpResult.Map(result);
    }

    // API-043
    [HttpGet("employees/{employeeId:guid}/leave-ledger")]
    [Authorize(Roles = ReadRoles)]
    [ProducesResponseType(
        typeof(LeaveLedgerPageResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> GetEmployeeLeaveLedger(
        [FromRoute] Guid employeeId,
        [FromQuery] LeaveLedgerQuery query,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result =
            await _service.GetEmployeeLedgerAsync(
                actorUserId,
                employeeId,
                query,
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
