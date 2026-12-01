using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Reports;
using NexaHR.Application.Interfaces.Reports;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers;

[ApiController]
[Authorize(Roles = AppRoles.HRManager + "," + AppRoles.CEO)]
[Route("api/v1/reports")]
[ResponseCache(
    NoStore = true,
    Location = ResponseCacheLocation.None)]
[Tags("Reports")]
public sealed class ReportsController : ControllerBase
{
    private readonly IReportService _reports;

    public ReportsController(
        IReportService reports)
    {
        _reports = reports;
    }

    // API-150
    [HttpGet("{reportType}")]
    [ProducesResponseType(
        typeof(ReportResponse),
        StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(
        StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> GetReport(
        [FromRoute] string reportType,
        [FromQuery] ReportQuery query,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorUserId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _reports.GetReportAsync(
            actorUserId,
            reportType,
            query,
            cancellationToken);

        if (result.Success &&
            result.Data is not null)
        {
            return Ok(result.Data);
        }

        return MapFailure(
            result.Code,
            result.Message);
    }

    // API-151
    [HttpGet("{reportType}/export")]
    [ProducesResponseType(
        typeof(FileContentResult),
        StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    [ProducesResponseType(
        StatusCodes.Status503ServiceUnavailable)]
    public async Task<IActionResult> ExportReport(
        [FromRoute] string reportType,
        [FromQuery] ReportQuery query,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorUserId(out var actorUserId))
        {
            return Unauthorized();
        }

        var result = await _reports.ExportReportAsync(
            actorUserId,
            reportType,
            query,
            cancellationToken);

        if (!result.Success ||
            result.Data is null)
        {
            return MapFailure(
                result.Code,
                result.Message);
        }

        Response.Headers["X-Content-Type-Options"] =
            "nosniff";

        return File(
            result.Data.Content,
            result.Data.ContentType,
            result.Data.FileName);
    }

    private bool TryGetActorUserId(
        out Guid actorUserId)
    {
        var claim = User.FindFirstValue(
            ClaimTypes.NameIdentifier);

        return Guid.TryParse(
            claim,
            out actorUserId)
            && actorUserId != Guid.Empty;
    }

    private IActionResult MapFailure(
        string code,
        string message)
    {
        var body = new
        {
            code,
            message
        };

        return code switch
        {
            "ValidationError" =>
                BadRequest(body),

            "Forbidden" =>
                StatusCode(
                    StatusCodes.Status403Forbidden,
                    body),

            "NotFound" =>
                NotFound(body),

            "IntegrationPending" =>
                StatusCode(
                    StatusCodes.Status503ServiceUnavailable,
                    body),

            _ =>
                StatusCode(
                    StatusCodes.Status500InternalServerError,
                    new
                    {
                        code = "InternalError",
                        message =
                            "The report operation could not be completed."
                    })
        };
    }
}
