using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Jira;

public sealed class CreateJiraSyncRunRequest
{
    [Required]
    [StringLength(30)]
    public string Scope { get; init; } = string.Empty;

    [Range(typeof(long), "1", "9223372036854775807")]
    public long ExpectedConfigurationVersion { get; init; }

    [Range(typeof(long), "1", "9223372036854775807")]
    public long? ExpectedMappingVersion { get; init; }
}
