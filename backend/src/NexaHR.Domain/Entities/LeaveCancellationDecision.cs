namespace NexaHR.Domain.Entities;

public sealed class LeaveCancellationDecision
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid LeaveCancellationRequestId { get; set; }

    public LeaveCancellationRequest LeaveCancellationRequest
        { get; set; } = null!;

    public string Decision { get; set; } = string.Empty;

    public string? Comment { get; set; }

    public Guid DecidedByUserId { get; set; }

    public string DecidedByRole { get; set; }
        = string.Empty;

    public DateTime DecidedAtUtc { get; set; }
        = DateTime.UtcNow;

    public int? PreviousBalanceDays { get; set; }

    public int? ResultingBalanceDays { get; set; }

    public int RestoredDays { get; set; }

    public byte[] CancellationRowVersionSnapshot
        { get; set; } = [];

    public string? IdempotencyKey { get; set; }
}
