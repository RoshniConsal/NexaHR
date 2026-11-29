using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Onboarding;
using NexaHR.Application.Interfaces.Onboarding;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers;

[ApiController]
[Authorize(Roles = AppRoles.HRManager + "," + AppRoles.Employee)]
[Route("api/v1")]
[ResponseCache(
    NoStore = true,
    Location = ResponseCacheLocation.None)]
[Tags("Onboarding")]
public sealed class OnboardingController : ControllerBase
{
    private readonly IOnboardingService _service;

    public OnboardingController(
        IOnboardingService service)
    {
        _service = service;
    }

    // API-114 | Package 3 | Nithu
    [HttpGet("onboarding")]
    [ProducesResponseType(
        typeof(OnboardingListResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    public async Task<IActionResult> GetOnboarding(
        [FromQuery] OnboardingListQuery query,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        var result = await _service.GetOnboardingAsync(
            actorUserId,
            query,
            cancellationToken);

        return MapResult(result);
    }

    // API-115 | Package 3 | Nithu
    [HttpGet("employees/{employeeId:guid}/onboarding")]
    [ProducesResponseType(
        typeof(EmployeeOnboardingResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> GetEmployeeOnboarding(
        Guid employeeId,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        var result =
            await _service.GetEmployeeOnboardingAsync(
                actorUserId,
                employeeId,
                cancellationToken);

        return MapResult(result);
    }

    // API-116 | Package 3 | Nithu
    [HttpPut("onboarding-tasks/{taskId:guid}/completion")]
    [ProducesResponseType(
        typeof(OnboardingCompletionResponse), 200)]
    [ProducesResponseType(400)]
    [ProducesResponseType(401)]
    [ProducesResponseType(403)]
    [ProducesResponseType(404)]
    [ProducesResponseType(409)]
    public async Task<IActionResult> CompleteTask(
        Guid taskId,
        [FromBody] CompleteOnboardingTaskRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        var result = await _service.CompleteTaskAsync(
            actorUserId,
            taskId,
            request,
            cancellationToken);

        return MapResult(result);
    }

    private bool TryGetActor(out Guid actorUserId)
    {
        return Guid.TryParse(
            User.FindFirstValue(
                ClaimTypes.NameIdentifier),
            out actorUserId)
            && actorUserId != Guid.Empty;
    }

    private IActionResult MapResult<T>(
        OnboardingOperationResult<T> result)
    {
        if (result.Success)
            return Ok(result.Data);

        var status = result.Code switch
        {
            "ValidationError" => 400,
            "Forbidden" => 403,
            "NotFound" => 404,
            "Conflict" => 409,
            _ => 500
        };

        return StatusCode(
            status,
            new
            {
                success = false,

                code = status == 500
                    ? "InternalError"
                    : result.Code,

                message = status == 500
                    ? "An unexpected onboarding error occurred."
                    : result.Message
            });
    }
}
