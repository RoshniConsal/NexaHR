using NexaHR.Application.DTOs.Vacancies;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;

namespace NexaHR.Infrastructure.Services.Vacancies;

internal static class InterviewScorecard
{
    internal const int MaximumCriteria = 100;

    internal static IQueryable<VacancyCriterion> ForRevision(
        IQueryable<VacancyCriterion> criteria, Guid revisionId)
    {
        return criteria.Where(c => c.VacancyRevisionId == revisionId &&
                                   c.Kind == VacancyCriterionKinds.InterviewCriterion);
    }

    internal static bool HasSupportedCount(int count) =>
        count is >= 1 and <= MaximumCriteria;

    internal static string? Validate(
        IReadOnlyList<VacancyInterviewCriterionRequest?>? criteria,
        bool required)
    {
        if (criteria is null)
            return "Interview criteria must be an array.";

        if ((required || criteria.Count != 0) && !HasSupportedCount(criteria.Count))
            return "The interview scorecard must contain between 1 and 100 criteria.";

        var labels = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var criterion in criteria)
        {
            var label = criterion?.Label?.Trim();
            if (criterion is null || string.IsNullOrEmpty(label) || label.Length > 200)
                return "Each interview criterion must have a label of 1 to 200 characters.";

            if (!labels.Add(label))
                return "Interview criterion labels must be unique (ignoring case).";

            if (criterion.Weight < 0 || criterion.Weight > 999.99m ||
                decimal.Round(criterion.Weight, 2) != criterion.Weight)
            {
                return "Interview criterion weights must be between 0 and 999.99 with at most two decimal places.";
            }
        }

        return null;
    }

    internal static IEnumerable<VacancyCriterion> Build(
        Guid revisionId, IEnumerable<VacancyInterviewCriterionRequest?> criteria)
    {
        return criteria.Select(c => new VacancyCriterion
        {
            VacancyRevisionId = revisionId,
            Kind = VacancyCriterionKinds.InterviewCriterion,
            Label = c!.Label!.Trim(),
            Weight = c.Weight
        });
    }
}
