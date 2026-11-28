using System.Globalization;
using System.Text;
using NexaHR.Application.DTOs.Offers;

namespace NexaHR.Infrastructure.Services.Offers;

public sealed partial class OfferService
{
    // API-110: Download an authorized issued offer version.
    public async Task<
        OfferOperationResult<OfferDocumentResponse>>
        GetDocumentAsync(
            Guid actorUserId,
            Guid offerId,
            int? version,
            CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();

        // Reuse role, ownership, exact-version and
        // lifecycle consistency validation.
        var result = await GetAsync(
            actorUserId,
            offerId,
            version,
            cancellationToken);

        if (!result.Success)
        {
            return Fail<OfferDocumentResponse>(
                result.Code,
                result.Message);
        }

        var details = result.Data;

        if (details is null ||
            details.OfferId != offerId ||
            details.Version < 1 ||
            (version.HasValue &&
             details.Version != version.Value))
        {
            return Fail<OfferDocumentResponse>(
                "Conflict",
                "Issued offer version is unavailable.");
        }

        var culture = CultureInfo.InvariantCulture;

        var issuedLocal = TimeZoneInfo.ConvertTimeFromUtc(
            AsUtc(details.IssuedAtUtc),
            BusinessTimeZone);

        var deadlineLocal = TimeZoneInfo.ConvertTimeFromUtc(
            AsUtc(details.ResponseDeadlineUtc),
            BusinessTimeZone);

        var document = new StringBuilder();

        document.AppendLine("NexaHR");
        document.AppendLine("EMPLOYMENT OFFER");
        document.AppendLine(
            "Issued offer version summary");

        document.AppendLine(
            new string('=', 60));

        document.AppendLine();

        document.AppendLine(
            $"Offer reference: {details.OfferId:D}");

        document.AppendLine(
            $"Application reference: {details.ApplicationId:D}");

        document.AppendLine(
            $"Offer version: {details.Version}");

        document.AppendLine(
            $"Vacancy revision: {details.VacancyRevisionId:D}");

        document.AppendLine();

        document.AppendLine(
            $"Position: {details.Position}");

        document.AppendLine(
            $"Employment type: {details.EmploymentType}");

        document.AppendLine(
            $"Proposed joining date: " +
            details.ProposedJoiningDate.ToString(
                "yyyy-MM-dd", culture));

        document.AppendLine(
            $"Issued at: " +
            issuedLocal.ToString(
                "yyyy-MM-dd HH:mm:ss", culture) +
            " (Asia/Colombo)");

        document.AppendLine(
            $"Response deadline: " +
            deadlineLocal.ToString(
                "yyyy-MM-dd HH:mm:ss", culture) +
            " (Asia/Colombo)");

        document.AppendLine();

        document.AppendLine("ISSUED TERMS");
        document.AppendLine(
            new string('-', 60));

        document.AppendLine(details.Terms);

        document.AppendLine();

        document.AppendLine(
            new string('-', 60));

        document.AppendLine(
            "This document reproduces the issued terms " +
            "of the selected offer version.");

        document.AppendLine(
            "Refer to the authenticated NexaHR portal " +
            "for current status and response availability.");

        // Do not include internal selection reasons,
        // interview feedback, private HR notes,
        // candidate interest evidence or concurrency tokens.
        //
        // Do not include mutable status or response details
        // in the issued-version document.

        var content = Encoding.UTF8.GetBytes(
            document.ToString());

        var fileName =
            $"NexaHR-Offer-{details.OfferId:N}" +
            $"-v{details.Version}.txt";

        cancellationToken.ThrowIfCancellationRequested();

        return Ok(new OfferDocumentResponse(
            content,
            "text/plain; charset=utf-8",
            fileName));
    }
}
