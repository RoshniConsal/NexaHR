using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Application.Interfaces.LeaveManagement;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Leave;

[ApiController]
[Route("api/v1/leave-cancellations")]
[Authorize]
[Tags("Leave Management")]
public sealed class LeaveCancellationsController : ControllerBase
{
    private const string ReadRoles =
        AppRoles.Employee + "," +
        AppRoles.HRManager + "," + AppRoles.CEO;

    private const string ApproverRoles =
        AppRoles.HRManager + "," + AppRoles.CEO;

    private readonly ILeaveManagementService _service;

    public LeaveCancellationsController(ILeaveManagementService service)
    {
        _service = service;
    }

    // API-134
    [HttpGet("{cancellationId:guid}")]
    [Authorize(Roles = ReadRoles)]
    [ProducesResponseType(typeof(LeaveCancellationDetailResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> GetCancellationById(
        [FromRoute] Guid cancellationId,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.GetCancellationByIdAsync(
            actorUserId,
            cancellationId,
            cancellationToken);

        return LeaveHttpResult.Map(result, 200);
    }

    // API-135
    [HttpPost("{cancellationId:guid}/decisions")]
    [Authorize(Roles = ApproverRoles)]
    [ProducesResponseType(typeof(LeaveCancellationDetailResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> DecideCancellation(
        [FromRoute] Guid cancellationId,
        [FromBody] LeaveCancellationDecisionRequest request,
        [FromHeader(Name = "Idempotency-Key"), Required, StringLength(128)] string idempotencyKey,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        if (Request.Headers["Idempotency-Key"].Count != 1 ||
            string.IsNullOrWhiteSpace(idempotencyKey) ||
            idempotencyKey.Length > 128 ||
            idempotencyKey.Contains(',') ||
            idempotencyKey.Any(char.IsControl))
        {
            return BadRequest(new
            {
                errorCode = "LEAVE_INVALID_IDEMPOTENCY_KEY",
                message = "A single valid Idempotency-Key header is required."
            });
        }

        var key = idempotencyKey.Trim();

        if (request.IdempotencyKey is not null &&
            !string.Equals(
                request.IdempotencyKey.Trim(),
                key, StringComparison.Ordinal))
        {
            return BadRequest(new
            {
                errorCode = "LEAVE_IDEMPOTENCY_KEY_MISMATCH",
                message = "Header and body idempotency keys must match."
            });
        }

        request.IdempotencyKey = key;

        var result = await _service.DecideCancellationAsync(
            actorUserId,
            cancellationId,
            request,
            cancellationToken);

        return LeaveHttpResult.Map(result, 200);
    }

    private bool TryGetActorId(out Guid actorUserId)
    {
        var value = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        return Guid.TryParse(value, out actorUserId) &&
               actorUserId != Guid.Empty;
    }
}
