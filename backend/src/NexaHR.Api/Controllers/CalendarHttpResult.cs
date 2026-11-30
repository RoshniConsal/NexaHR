using Microsoft.AspNetCore.Mvc;
using NexaHR.Application.Interfaces.Calendar;

namespace NexaHR.Api.Controllers;

internal static class CalendarHttpResult
{
    public static IActionResult Map<T>(
        CalendarServiceResult<T> result,
        int successStatus = 200)
    {
        if (result.IsSuccess)
        {
            return new ObjectResult(result.Data)
            {
                StatusCode = successStatus
            };
        }

        var status = result.Status switch
        {
            CalendarResultStatus.ValidationError => 400,
            CalendarResultStatus.Unauthorized => 401,
            CalendarResultStatus.Forbidden => 403,
            CalendarResultStatus.NotFound => 404,
            CalendarResultStatus.Conflict => 409,
            _ => 500
        };

        return new ObjectResult(new
        {
            errorCode = result.ErrorCode,
            message = result.Message
        })
        {
            StatusCode = status
        };
    }
}
