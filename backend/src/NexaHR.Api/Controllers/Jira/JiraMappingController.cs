using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Jira;

[ApiController]
[Route("api/v1/integrations/jira/mappings")]
[Authorize(Roles = AppRoles.HRManager)]
[ResponseCache(
    Duration = 0,
    Location = ResponseCacheLocation.None,
    NoStore = true)]
public sealed class JiraMappingController : ControllerBase
{
    private readonly IJiraMappingService _service;

    public JiraMappingController(
        IJiraMappingService service)
    {
        _service = service;
    }

    // API-139: Retrieve employee Jira mappings.
    [HttpGet]
    public async Task<IActionResult> GetMappings(
        [FromQuery] Guid? employeeId = null,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActor(out var actorUserId))
        {
            return AuthenticationRequired();
        }

        var result = await _service.GetMappingsAsync(
            actorUserId,
            employeeId,
            page,
            pageSize,
            cancellationToken);

        return ToHttpResult(result);
    }

    // API-140: Create or update an employee mapping.
    [HttpPut("{employeeId}")]
    public async Task<IActionResult> UpdateMapping(
        [FromRoute] Guid employeeId,
        [FromBody] UpdateJiraMappingRequest request,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActor(out var actorUserId))
        {
            return AuthenticationRequired();
        }

        var result = await _service.UpdateMappingAsync(
            actorUserId,
            employeeId,
            request,
            cancellationToken);

        return ToHttpResult(result);
    }

    // API-141: Remove an employee mapping.
    [HttpDelete("{employeeId}")]
    public async Task<IActionResult> RemoveMapping(
        [FromRoute] Guid employeeId,
        [FromQuery] long expectedConfigurationVersion,
        [FromQuery] long expectedMappingVersion,
        CancellationToken cancellationToken = default)
    {
        if (!TryGetActor(out var actorUserId))
        {
            return AuthenticationRequired();
        }

        var result = await _service.RemoveMappingAsync(
            actorUserId,
            employeeId,
            expectedConfigurationVersion,
            expectedMappingVersion,
            cancellationToken);

        return ToHttpResult(result);
    }

    private bool TryGetActor(out Guid actorUserId)
    {
        return Guid.TryParse(
                   User.FindFirstValue(
                       ClaimTypes.NameIdentifier),
                   out actorUserId) &&
               actorUserId != Guid.Empty;
    }

    private IActionResult AuthenticationRequired()
    {
        return Unauthorized(new
        {
            errorCode = "AUTH_REQUIRED",
            message = "Authentication required."
        });
    }

    private IActionResult ToHttpResult<T>(
        JiraServiceResult<T> result)
        where T : class
    {
        if (result.IsSuccess &&
            result.StatusCode == 200 &&
            result.Data is not null)
        {
            return Ok(result.Data);
        }

        if (!result.IsSuccess &&
            result.StatusCode is
                400 or 401 or 403 or 404 or 409 or
                429 or 500 or 502 or 503 or 504)
        {
            return StatusCode(
                result.StatusCode,
                new
                {
                    errorCode = result.ErrorCode ??
                        "JIRA_REQUEST_FAILED",
                    message = result.Message ??
                        "Jira request failed."
                });
        }

        return StatusCode(500, new
        {
            errorCode = "JIRA_REQUEST_FAILED",
            message = "Unable to complete Jira request."
        });
    }
}
