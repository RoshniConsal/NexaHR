using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Jira;

public sealed class UpdateJiraConnectionRequest
{
    [Required]
    [StringLength(500)]
    public string SiteUrl { get; init; } = string.Empty;

    [Required]
    [StringLength(100)]
    public string ProjectKey { get; init; } = string.Empty;

    [Range(
        typeof(long),
        "0",
        "9223372036854775807")]
    public long ExpectedConfigurationVersion
    {
        get;
        init;
    }
}
