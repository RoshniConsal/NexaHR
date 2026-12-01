using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.Interfaces.Leave;

namespace NexaHR.Api.Controllers.Leave;

internal static class LeaveHttpResult
{
    internal static IActionResult Map<T>(
        LeaveServiceResult<T> result,
        int successStatusCode = StatusCodes.Status200OK)
    {
        if (result.IsSuccess)
        {
            return new ObjectResult(result.Data)
            {
                StatusCode = successStatusCode
            };
        }

        var statusCode = result.Status switch
        {
            LeaveResultStatus.ValidationError =>
                StatusCodes.Status400BadRequest,

            LeaveResultStatus.Unauthorized =>
                StatusCodes.Status401Unauthorized,

            LeaveResultStatus.Forbidden =>
                StatusCodes.Status403Forbidden,

            LeaveResultStatus.NotFound =>
                StatusCodes.Status404NotFound,

            LeaveResultStatus.Conflict =>
                StatusCodes.Status409Conflict,

            _ => StatusCodes.Status500InternalServerError
        };

        return new ObjectResult(new
        {
            errorCode = statusCode ==
                StatusCodes.Status500InternalServerError
                    ? "INTERNAL_ERROR"
                    : result.ErrorCode,

            message = statusCode ==
                StatusCodes.Status500InternalServerError
                    ? "An unexpected error occurred."
                    : result.Message
        })
        {
            StatusCode = statusCode
        };
    }
}
