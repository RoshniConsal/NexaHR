using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Jira;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Jira;

[ApiController]
[Route("api/v1/integrations/jira/sync-runs")]
[Authorize(Roles = AppRoles.HRManager + "," + AppRoles.Employee)]
[ResponseCache(
    Duration = 0,
    Location = ResponseCacheLocation.None,
    NoStore = true)]
public sealed class JiraSyncController : ControllerBase
{
    private readonly IJiraSyncService _syncService;

    public JiraSyncController(
        IJiraSyncService syncService)
    {
        _syncService = syncService;
    }

    [HttpPost]
    [ProducesResponseType(
        typeof(JiraSyncRunDto),
        StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> CreateSyncRun(
        [FromBody] CreateJiraSyncRunRequest request,
        CancellationToken cancellationToken)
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

        var result = await _syncService
            .CreateSyncRunAsync(
                actorUserId,
                request,
                cancellationToken);

        if (result.IsSuccess &&
            result.Data is not null)
        {
            return StatusCode(
                StatusCodes.Status202Accepted,
                result.Data);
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
