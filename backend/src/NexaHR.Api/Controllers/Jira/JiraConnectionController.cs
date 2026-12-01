using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Jira;

[ApiController]
[Route("api/v1/integrations/jira/connection")]
[Authorize(Roles = AppRoles.HRManager)]
[ResponseCache(
    Duration = 0,
    Location = ResponseCacheLocation.None,
    NoStore = true)]
public sealed class JiraConnectionController : ControllerBase
{
    private readonly IJiraConnectionService _service;

    public JiraConnectionController(
        IJiraConnectionService service)
    {
        _service = service;
    }

    // API-136
    [HttpGet]
    [ProducesResponseType(
        typeof(JiraConnectionDto),
        StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> GetConnection(
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized(new
            {
                errorCode = "AUTH_REQUIRED",
                message = "Authentication is required."
            });
        }

        var result = await _service.GetConnectionAsync(
            actorUserId,
            cancellationToken);

        return ToHttpResult(result);
    }

    // API-137
    [HttpPut]
    [ProducesResponseType(
        typeof(JiraConnectionDto),
        StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType(StatusCodes.Status500InternalServerError)]
    [ProducesResponseType(StatusCodes.Status502BadGateway)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    [ProducesResponseType(StatusCodes.Status504GatewayTimeout)]
    public async Task<IActionResult> UpdateConnection(
        [FromBody] UpdateJiraConnectionRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorUserId))
        {
            return Unauthorized(new
            {
                errorCode = "AUTH_REQUIRED",
                message = "Authentication is required."
            });
        }

        var result = await _service.UpdateConnectionAsync(
            actorUserId,
            request,
            cancellationToken);

        return ToHttpResult(result);
    }

    private bool TryGetActorId(out Guid actorUserId)
    {
        var subject = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        return Guid.TryParse(subject, out actorUserId)
            && actorUserId != Guid.Empty;
    }

    private IActionResult ToHttpResult(
        JiraServiceResult<JiraConnectionDto> result)
    {
        if (result.IsSuccess && result.Data is not null)
        {
            return StatusCode(
                result.StatusCode,
                result.Data);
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
                    errorCode = result.ErrorCode
                        ?? "JIRA_REQUEST_FAILED",
                    message = result.Message
                        ?? "The Jira request could not be completed."
                });
        }

        return StatusCode(
            StatusCodes.Status500InternalServerError,
            new
            {
                errorCode = "JIRA_REQUEST_FAILED",
                message = "The Jira request could not be completed."
            });
    }
}
