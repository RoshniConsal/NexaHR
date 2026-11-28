using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using NexaHR.Application.DTOs.Activation;
using NexaHR.Application.Interfaces.Activation;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/applications")]
[Tags("Employee Activation")]
[ResponseCache(
    NoStore = true,
    Location = ResponseCacheLocation.None)]
public sealed class EmployeeActivationController
    : ControllerBase
{
    private readonly IEmployeeActivationService _service;

    public EmployeeActivationController(
        IEmployeeActivationService service)
    {
        _service = service;
    }

    // API-111
    [HttpPost("{applicationId:guid}/work-email-verifications")]
    [Authorize(Roles = AppRoles.HRManager)]
    [EnableRateLimiting("auth-sensitive")]
    public async Task<IActionResult> RequestVerification(
        Guid applicationId,
        [FromBody]
        RequestApplicationWorkEmailVerificationRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        var result =
            await _service.RequestWorkEmailVerificationAsync(
                actorUserId,
                applicationId,
                request,
                cancellationToken);

        return ToActionResult(result);
    }

    // API-112
    [HttpPost("{applicationId:guid}/work-email-verifications/confirm")]
    [AllowAnonymous]
    [EnableRateLimiting("auth-sensitive")]
    public async Task<IActionResult> ConfirmVerification(
        Guid applicationId,
        [FromBody]
        ConfirmApplicationWorkEmailVerificationRequest request,
        CancellationToken cancellationToken)
    {
        var result =
            await _service.ConfirmWorkEmailVerificationAsync(
                applicationId,
                request,
                cancellationToken);

        if (result.Status ==
            ActivationOperationStatus.Success)
        {
            return Ok(new
            {
                applicationId,
                verified = true
            });
        }

        return ToActionResult(result);
    }

    // API-113
    [HttpPost("{applicationId:guid}/activation")]
    [Authorize(Roles = AppRoles.HRManager)]
    public async Task<IActionResult> ActivateEmployee(
        Guid applicationId,
        [FromHeader(Name = "Idempotency-Key")]
        string? idempotencyKey,
        [FromBody] ActivateEmployeeRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        if (string.IsNullOrWhiteSpace(idempotencyKey)
            || Request.Headers["Idempotency-Key"].Count != 1)
        {
            return BadRequest(new
            {
                errorCode = "IdempotencyKeyRequired",
                message =
                    "A single Idempotency-Key header is required."
            });
        }

        var result = await _service.ActivateAsync(
            actorUserId,
            applicationId,
            idempotencyKey,
            request,
            cancellationToken);

        return ToActionResult(result);
    }

    private bool TryGetActor(out Guid actorUserId)
    {
        return Guid.TryParse(
            User.FindFirstValue(ClaimTypes.NameIdentifier),
            out actorUserId)
            && actorUserId != Guid.Empty;
    }

    private IActionResult ToActionResult<T>(
        ActivationOperationResult<T> result)
    {
        if (result.Status ==
            ActivationOperationStatus.Success)
        {
            return Ok(result.Data);
        }

        var status = result.Status switch
        {
            ActivationOperationStatus.ValidationError => 400,
            ActivationOperationStatus.Forbidden => 403,
            ActivationOperationStatus.NotFound => 404,
            ActivationOperationStatus.Conflict => 409,
            ActivationOperationStatus.Unavailable => 503,
            _ => 500
        };

        if (status == 500)
        {
            return StatusCode(500, new
            {
                errorCode = "ActivationInternalError",
                message = "The activation operation failed."
            });
        }

        return StatusCode(status, new
        {
            errorCode = result.ErrorCode,
            message = result.Message
        });
    }
}
