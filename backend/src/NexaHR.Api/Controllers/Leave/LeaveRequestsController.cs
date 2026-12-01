using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.LeaveManagement;
using NexaHR.Application.Interfaces.LeaveManagement;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Leave;

[ApiController]
[Route("api/v1/leave-requests")]
[Authorize]
[Tags("Leave Management")]
public sealed class LeaveRequestsController : ControllerBase
{
    private const string ReadRoles =
        AppRoles.Employee + "," +
        AppRoles.HRManager + "," + AppRoles.CEO;

    private const string ApproverRoles =
        AppRoles.HRManager + "," + AppRoles.CEO;

    private const string OwnRoles =
        AppRoles.Employee + "," + AppRoles.HRManager;

    private readonly ILeaveManagementService _service;

    public LeaveRequestsController(ILeaveManagementService service)
    {
        _service = service;
    }

    // API-126
    [HttpPost("preview")]
    [Authorize(Roles = OwnRoles)]
    [ProducesResponseType(typeof(LeavePreviewResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> Preview(
        [FromBody] LeavePreviewRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.PreviewAsync(
            actorUserId,
            request,
            cancellationToken);

        return LeaveHttpResult.Map(result, 200);
    }

    // API-127
    [HttpGet]
    [Authorize(Roles = ReadRoles)]
    [ProducesResponseType(typeof(LeaveRequestPageResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> GetRequests(
        [FromQuery] LeaveRequestQuery request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.GetRequestsAsync(
            actorUserId,
            request,
            cancellationToken);

        return LeaveHttpResult.Map(result, 200);
    }

    // API-128
    [HttpPost]
    [Authorize(Roles = OwnRoles)]
    [ProducesResponseType(typeof(LeaveRequestDetailResponse), 201)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> CreateRequest(
        [FromBody] CreateLeaveRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.CreateRequestAsync(
            actorUserId,
            request,
            cancellationToken);

        return LeaveHttpResult.Map(result, 201);
    }

    // API-129
    [HttpGet("{requestId:guid}")]
    [Authorize(Roles = ReadRoles)]
    [ProducesResponseType(typeof(LeaveRequestDetailResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> GetRequestById(
        [FromRoute] Guid requestId,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.GetRequestByIdAsync(
            actorUserId,
            requestId,
            cancellationToken);

        return LeaveHttpResult.Map(result, 200);
    }

    // API-130
    [HttpGet("{requestId:guid}/impact-preview")]
    [Authorize(Roles = ApproverRoles)]
    [ProducesResponseType(typeof(LeaveApprovalImpactResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> GetApprovalImpact(
        [FromRoute] Guid requestId,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.GetApprovalImpactAsync(
            actorUserId,
            requestId,
            cancellationToken);

        return LeaveHttpResult.Map(result, 200);
    }

    // API-131
    [HttpPost("{requestId:guid}/decisions")]
    [Authorize(Roles = ApproverRoles)]
    [ProducesResponseType(typeof(LeaveRequestDetailResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> DecideRequest(
        [FromRoute] Guid requestId,
        [FromBody] LeaveRequestDecisionRequest request,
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

        var result = await _service.DecideRequestAsync(
            actorUserId,
            requestId,
            request,
            cancellationToken);

        return LeaveHttpResult.Map(result, 200);
    }

    // API-132
    [HttpPost("{requestId:guid}/pending-cancellation")]
    [Authorize(Roles = OwnRoles)]
    [ProducesResponseType(typeof(LeaveRequestDetailResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> CancelPendingRequest(
        [FromRoute] Guid requestId,
        [FromBody] PendingLeaveCancellationRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.CancelPendingRequestAsync(
            actorUserId,
            requestId,
            request,
            cancellationToken);

        return LeaveHttpResult.Map(result, 200);
    }

    // API-133
    [HttpPost("{requestId:guid}/cancellation-requests")]
    [Authorize(Roles = OwnRoles)]
    [ProducesResponseType(typeof(LeaveCancellationDetailResponse), 201)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    [ProducesResponseType(500)]
    public async Task<IActionResult> CreateCancellation(
        [FromRoute] Guid requestId,
        [FromBody] CreateLeaveCancellationRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _service.CreateCancellationAsync(
            actorUserId,
            requestId,
            request,
            cancellationToken);

        return LeaveHttpResult.Map(result, 201);
    }

    private bool TryGetActorId(out Guid actorUserId)
    {
        var value = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        return Guid.TryParse(value, out actorUserId) &&
               actorUserId != Guid.Empty;
    }
}
