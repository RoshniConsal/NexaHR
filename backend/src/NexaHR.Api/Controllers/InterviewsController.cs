using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.DTOs.Interviews;
using NexaHR.Application.Interfaces.Interviews;
using NexaHR.Domain.Constants;

namespace NexaHR.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/v1/interviews")]
[ResponseCache(
    NoStore = true,
    Location = ResponseCacheLocation.None)]
public sealed class InterviewsController : ControllerBase
{
    private readonly IInterviewService _service;

    private const string ReadRoles =
        AppRoles.HRManager + "," +
        AppRoles.Candidate + "," +
        AppRoles.Employee;

    public InterviewsController(
        IInterviewService service)
    {
        _service = service;
    }

    private bool TryGetActorId(out Guid actorId)
    {
        return Guid.TryParse(
            User.FindFirstValue(ClaimTypes.NameIdentifier),
            out actorId) &&
            actorId != Guid.Empty;
    }

    private IActionResult ToResponse<T>(
        InterviewOperationResult<T> result)
    {
        if (result.Success)
            return Ok(result);

        return result.Code switch
        {
            "Forbidden" => StatusCode(403, result),
            "NotFound" => NotFound(result),
            "Conflict" or "InterviewScorecardUnavailable" => Conflict(result),
            "ValidationError" => BadRequest(result),

            _ => StatusCode(500, new
            {
                success = false,
                code = "InternalError",
                message = "The request could not be completed."
            })
        };
    }

    // API-097: Role-scoped interview list.
    [HttpGet]
    [Authorize(Roles = ReadRoles)]
    public async Task<IActionResult> GetInterviews(
        [FromQuery] InterviewListQuery request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorId))
            return Unauthorized();

        var result = await _service.GetInterviewsAsync(
            actorId,
            request,
            cancellationToken);

        return ToResponse(result);
    }

    // API-098: Schedule an application interview.
    [HttpPost(
        "~/api/v1/applications/{applicationId:guid}/interviews")]
    [Authorize(Roles = AppRoles.HRManager)]
    public async Task<IActionResult> ScheduleInterview(
        Guid applicationId,
        [FromBody] ScheduleInterviewRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorId))
            return Unauthorized();

        var result = await _service.ScheduleInterviewAsync(
            actorId,
            applicationId,
            request,
            cancellationToken);

        return ToResponse(result);
    }

    // API-099: Get authorized interview details.
    [HttpGet("{interviewId:guid}")]
    [Authorize(Roles = ReadRoles)]
    public async Task<IActionResult> GetInterview(
        Guid interviewId,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorId))
            return Unauthorized();

        var result = await _service.GetInterviewAsync(
            actorId,
            interviewId,
            cancellationToken);

        return ToResponse(result);
    }

    // API-100: Reschedule an unfinished interview.
    [HttpPost("{interviewId:guid}/reschedules")]
    [Authorize(Roles = AppRoles.HRManager)]
    public async Task<IActionResult> RescheduleInterview(
        Guid interviewId,
        [FromBody] RescheduleInterviewRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorId))
            return Unauthorized();

        var result = await _service.RescheduleInterviewAsync(
            actorId,
            interviewId,
            request,
            cancellationToken);

        return ToResponse(result);
    }

    // API-101: Cancel an unfinished interview.
    [HttpPost("{interviewId:guid}/cancellations")]
    [Authorize(Roles = AppRoles.HRManager)]
    public async Task<IActionResult> CancelInterview(
        Guid interviewId,
        [FromBody] CancelInterviewRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorId))
            return Unauthorized();

        var result = await _service.CancelInterviewAsync(
            actorId,
            interviewId,
            request,
            cancellationToken);

        return ToResponse(result);
    }

    // API-102: Append a private feedback version.
    [HttpPut("{interviewId:guid}/feedback")]
    [Authorize(Roles = AppRoles.HRManager)]
    public async Task<IActionResult> SaveFeedback(
        Guid interviewId,
        [FromBody] SaveInterviewFeedbackRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorId))
            return Unauthorized();

        var result = await _service.SaveFeedbackAsync(
            actorId,
            interviewId,
            request,
            cancellationToken);

        return ToResponse(result);
    }

    // API-103: Complete a round with valid feedback.
    [HttpPost("{interviewId:guid}/completion")]
    [Authorize(Roles = AppRoles.HRManager)]
    public async Task<IActionResult> CompleteInterview(
        Guid interviewId,
        [FromBody] CompleteInterviewRequest request,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorId))
            return Unauthorized();

        var result = await _service.CompleteInterviewAsync(
            actorId,
            interviewId,
            request,
            cancellationToken);

        return ToResponse(result);
    }

    // API-104: Get authorized interview history.
    [HttpGet("{interviewId:guid}/history")]
    [Authorize(Roles = ReadRoles)]
    public async Task<IActionResult> GetInterviewHistory(
        Guid interviewId,
        CancellationToken cancellationToken)
    {
        if (!TryGetActorId(out var actorId))
            return Unauthorized();

        var result = await _service.GetInterviewHistoryAsync(
            actorId,
            interviewId,
            cancellationToken);

        return ToResponse(result);
    }
}
