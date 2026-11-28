using System.ComponentModel.DataAnnotations;

namespace NexaHR.Application.DTOs.Activation;

public sealed class ActivateEmployeeRequest
{
    [Required]
    public Guid? OfferVersionId { get; init; }

    [Required]
    public Guid? WorkEmailVerificationId { get; init; }

    [Required]
    [StringLength(50)]
    public string EmployeeNumber { get; init; } =
        string.Empty;

    [Required]
    public Guid? DepartmentId { get; init; }

    [Required]
    [StringLength(200)]
    public string Designation { get; init; } =
        string.Empty;

    [Required]
    public DateOnly? JoiningDate { get; init; }

    [Required]
    [StringLength(100)]
    public string ApplicationRowVersion { get; init; } =
        string.Empty;

    [Required]
    [StringLength(100)]
    public string OfferVersionRowVersion { get; init; } =
        string.Empty;

}
