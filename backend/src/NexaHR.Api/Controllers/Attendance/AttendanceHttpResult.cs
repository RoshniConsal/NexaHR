using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.Interfaces.Attendance;

namespace NexaHR.Api.Controllers.Attendance;

internal static class AttendanceHttpResult
{
    internal static IActionResult Map<T>(
        ControllerBase controller,
        AttendanceServiceResult<T> result)
    {
        if (result.IsSuccess)
        {
            return controller.Ok(result.Data);
        }

        var statusCode = result.Status switch
        {
            AttendanceResultStatus.ValidationError => 400,
            AttendanceResultStatus.Unauthorized => 401,
            AttendanceResultStatus.Forbidden => 403,
            AttendanceResultStatus.NotFound => 404,
            AttendanceResultStatus.Conflict => 409,
            _ => 500
        };

        return controller.StatusCode(
            statusCode,
            new
            {
                errorCode = statusCode == 500
                    ? "ATTENDANCE_OPERATION_FAILED"
                    : result.ErrorCode,

                message = statusCode == 500
                    ? "The attendance operation failed."
                    : result.Message
            });
    }

    internal static bool TryGetActor(
        ClaimsPrincipal user,
        out Guid actorUserId)
    {
        return Guid.TryParse(
            user.FindFirst(
                ClaimTypes.NameIdentifier)?.Value,
            out actorUserId)
            && actorUserId != Guid.Empty;
    }
}
