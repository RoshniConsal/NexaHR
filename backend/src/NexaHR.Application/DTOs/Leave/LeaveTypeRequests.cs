using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Leave;

public sealed class CreateLeaveTypeRequest
{
    [Required]
    [StringLength(150)]
    public string Name { get; set; } = string.Empty;

    [StringLength(500)]
    public string? Description { get; set; }

    [Required]
    public bool? IsPaid { get; set; }

    [Required]
    [StringLength(500)]
    public string ChangeReason { get; set; } = string.Empty;
}

public sealed class UpdateLeaveTypeRequest
{
    [StringLength(150)]
    public string? Name { get; set; }

    [StringLength(500)]
    public string? Description { get; set; }

    public bool ClearDescription { get; set; }

    public bool? IsPaid { get; set; }

    [Required]
    [StringLength(500)]
    public string ChangeReason { get; set; } = string.Empty;

    [Required]
    public string RowVersion { get; set; } = string.Empty;
}

public sealed class ArchiveLeaveTypeRequest
{
    [Required]
    [StringLength(500)]
    public string ChangeReason { get; set; } = string.Empty;

    [Required]
    public string RowVersion { get; set; } = string.Empty;
}
