using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Jira;

public sealed class UpdateJiraMappingRequest
{
    [Required]
    [StringLength(255, MinimumLength = 1)]
    public string JiraAccountId { get; init; } =
        string.Empty;

    [Required]
    [StringLength(50)]
    public string VerificationMethod { get; init; } =
        string.Empty;

    [Range(typeof(long), "1", "9223372036854775807")]
    public long ExpectedConfigurationVersion
    {
        get;
        init;
    }

    [Range(typeof(long), "0", "9223372036854775807")]
    public long ExpectedMappingVersion
    {
        get;
        init;
    }

    public bool ExternalVerificationConfirmed
    {
        get;
        init;
    }
}
