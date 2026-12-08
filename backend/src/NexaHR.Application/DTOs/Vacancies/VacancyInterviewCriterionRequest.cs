namespace NexaHR.Application.DTOs.Vacancies;

public sealed class VacancyInterviewCriterionRequest
{
    public string? Label { get; init; }

    public decimal Weight { get; init; } = 1;
}
