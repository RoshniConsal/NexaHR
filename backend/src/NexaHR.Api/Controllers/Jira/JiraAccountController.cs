using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.Interfaces.Jira;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers.Jira;

[ApiController]
[Route("api/v1/integrations/jira/accounts")]
[Authorize(Roles = AppRoles.HRManager)]
[ResponseCache(
    Duration = 0,
    Location = ResponseCacheLocation.None,
    NoStore = true)]
public sealed class JiraAccountController : ControllerBase
{
    private readonly IJiraAccountService _service;

    public JiraAccountController(
        IJiraAccountService service)
    {
        _service = service;
    }

    // API-138: Authorized Jira account lookup.
    [HttpGet]
    public async Task<IActionResult> SearchAccounts(
        [FromQuery] string? query = null,
        [FromQuery] string? accountId = null,
        [FromQuery] int startAt = 0,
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
                errorCode = "AUTH_REQUIRED",
                message = "Authentication required."
            });
        }

        var result = await _service.SearchAccountsAsync(
            actorUserId,
            query,
            accountId,
            startAt,
            cancellationToken);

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
