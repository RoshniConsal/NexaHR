using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Offers;
using NexaHR.Application.Interfaces.Offers;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/offers")]
[Tags("Offers")]
[ResponseCache(
    NoStore = true,
    Location = ResponseCacheLocation.None)]
public sealed class OffersController : ControllerBase
{
    private readonly IOfferService _service;

    public OffersController(IOfferService service)
    {
        _service = service;
    }

    private const string ReadRoles =
        AppRoles.HRManager + "," +
        AppRoles.Candidate + "," +
        AppRoles.Employee;

    private bool TryGetActor(out Guid actorUserId)
    {
        return Guid.TryParse(
            User.FindFirstValue(ClaimTypes.NameIdentifier),
            out actorUserId)
            && actorUserId != Guid.Empty;
    }

    private IActionResult MapResult<T>(
        OfferOperationResult<T> result)
    {
        if (result.Success)
            return Ok(result.Data);

        var statusCode = result.Code switch
        {
            "ValidationError" => 400,
            "Forbidden" => 403,
            "NotFound" => 404,
            "Conflict" => 409,
            _ => 500
        };

        return StatusCode(
            statusCode,
            new
            {
                code = result.Code,
                message = statusCode == 500
                    ? "Unable to complete the offer operation."
                    : result.Message
            });
    }

    // API-105: Role-scoped offer list.
    [HttpGet]
    [Authorize(Roles = ReadRoles)]
    public async Task<IActionResult> List(
        [FromQuery] OfferListQuery query,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        var result = await _service.ListAsync(
            actorUserId,
            query,
            cancellationToken);

        return MapResult(result);
    }

    // API-106: Issue or reissue an offer.
    [HttpPost(
        "/api/v1/applications/{applicationId:guid}/offers")]
    [Authorize(Roles = AppRoles.HRManager)]
    public async Task<IActionResult> Issue(
        Guid applicationId,
        [FromBody] IssueOfferRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        var result = await _service.IssueAsync(
            actorUserId,
            applicationId,
            request,
            cancellationToken);

        return MapResult(result);
    }

    // API-107: Exact offer version details.
    [HttpGet("{offerId:guid}")]
    [Authorize(Roles = ReadRoles)]
    public async Task<IActionResult> Get(
        Guid offerId,
        [FromQuery] OfferVersionQuery query,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        var result = await _service.GetAsync(
            actorUserId,
            offerId,
            query.Version,
            cancellationToken);

        return MapResult(result);
    }

    // API-108: Candidate accept or decline.
    [HttpPost("{offerId:guid}/responses")]
    [Authorize(Roles = AppRoles.Candidate)]
    public async Task<IActionResult> Respond(
        Guid offerId,
        [FromBody] RespondToOfferRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        var result = await _service.RespondAsync(
            actorUserId,
            offerId,
            request,
            cancellationToken);

        return MapResult(result);
    }

    // API-109: HR withdraws unanswered offer.
    [HttpPost("{offerId:guid}/withdrawals")]
    [Authorize(Roles = AppRoles.HRManager)]
    public async Task<IActionResult> Withdraw(
        Guid offerId,
        [FromBody] WithdrawOfferRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        var result = await _service.WithdrawAsync(
            actorUserId,
            offerId,
            request,
            cancellationToken);

        return MapResult(result);
    }

    // API-110: Download authorized issued version.
    [HttpGet("{offerId:guid}/document")]
    [Authorize(Roles = ReadRoles)]
    public async Task<IActionResult> DownloadDocument(
        Guid offerId,
        [FromQuery] OfferVersionQuery query,
        CancellationToken cancellationToken)
    {
        if (!TryGetActor(out var actorUserId))
            return Unauthorized();

        var result = await _service.GetDocumentAsync(
            actorUserId,
            offerId,
            query.Version,
            cancellationToken);

        if (!result.Success)
            return MapResult(result);

        if (result.Data is null)
        {
            return StatusCode(500, new
            {
                code = "DocumentUnavailable",
                message = "Offer document is unavailable."
            });
        }

        return File(
            result.Data.Content,
            result.Data.ContentType,
            result.Data.FileName);
    }
}
