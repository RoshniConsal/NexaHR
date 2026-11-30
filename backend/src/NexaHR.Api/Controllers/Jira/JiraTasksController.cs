using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Jira;

[ApiController]
[Route("api/v1/integrations/jira/tasks")]
[Authorize(Roles = AppRoles.HRManager + "," + AppRoles.Employee)]
[ResponseCache(
    Duration = 0,
    Location = ResponseCacheLocation.None,
    NoStore = true)]
public sealed class JiraTasksController : ControllerBase
{
    private readonly IJiraTaskService _service;

    public JiraTasksController(
        IJiraTaskService service)
    {
        _service = service;
    }

    [HttpGet]
    [ProducesResponseType(
        typeof(JiraTasksResponse),
        StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> GetTasks(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 50,
        [FromQuery] Guid? runId = null,
        CancellationToken cancellationToken = default)
    {
        if (!Guid.TryParse(
                User.FindFirstValue(
                    ClaimTypes.NameIdentifier),
                out var actorUserId) ||
            actorUserId == Guid.Empty)
        {
            return Unauthorized(new
            {
                errorCode = "UNAUTHORIZED",
                message = "Authentication is required."
            });
        }

        var result = await _service.GetTasksAsync(
            actorUserId,
            page,
            pageSize,
            runId,
            cancellationToken);

        if (result.IsSuccess &&
            result.Data is not null)
        {
            return Ok(result.Data);
        }

        return StatusCode(
            result.StatusCode,
            new
            {
                errorCode = result.ErrorCode,
                message = result.Message
            });
    }
}
