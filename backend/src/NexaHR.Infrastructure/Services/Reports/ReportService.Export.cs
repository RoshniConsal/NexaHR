using System.Globalization;
using System.Text;
using NexaHR.Application.DTOs.Reports;
using NexaHR.Application.Interfaces.Reports;

namespace NexaHR.Infrastructure.Services.Reports;

public sealed partial class ReportService : IReportService
{
    // API-151 entry point.
    public async Task<
        ReportOperationResult<ReportExportResponse>>
        ExportReportAsync(
            Guid actorUserId,
            string reportType,
            ReportQuery query,
            CancellationToken cancellationToken = default)
    {
        // Reuse the same authorization, filter validation,
        // transaction and projection used by API-150.
        var result = await ExecuteReportAsync(
            actorUserId,
            reportType,
            query,
            export: true,
            cancellationToken);

        if (!result.Success ||
            result.Data is null)
        {
            return Fail<ReportExportResponse>(
                result.Code,
                result.Message);
        }

        var report = result.Data;

        if (report.Rows.Count > MaximumExportRows)
        {
            return Fail<ReportExportResponse>(
                "ValidationError",
                "Export exceeds the maximum row limit. Narrow the filters.");
        }

        // Never silently export a partial dataset.
        if (report.Rows.Count != report.TotalCount)
        {
            return Fail<ReportExportResponse>(
                "InternalError",
                "The complete filtered dataset could not be exported.");
        }

        if (!HasValidReportColumns(report))
        {
            return Fail<ReportExportResponse>(
                "InternalError",
                "Report column validation failed.");
        }

        if (report.Projection == AggregateProjection &&
            !IsAggregateProjectionSafe(report))
        {
            return Fail<ReportExportResponse>(
                "InternalError",
                "Report projection validation failed.");
        }

        var csv = new StringBuilder();

        // Export metadata. These records contain no
        // additional personal information.
        AppendCsvRecord(
            csv,
            ["Report type", report.ReportType]);

        AppendCsvRecord(
            csv,
            ["Projection", report.Projection]);

        AppendCsvRecord(
            csv,
            ["As of UTC", report.AsOfUtc]);

        AppendCsvRecord(
            csv,
            ["Time zone", report.TimeZone]);

        AppendCsvRecord(
            csv,
            ["From date", report.Filters.FromDate]);

        AppendCsvRecord(
            csv,
            ["To date", report.Filters.ToDate]);

        AppendCsvRecord(
            csv,
            ["Department ID", report.Filters.DepartmentId]);

        AppendCsvRecord(
            csv,
            ["Vacancy ID", report.Filters.VacancyId]);

        AppendCsvRecord(
            csv,
            ["Stage", report.Filters.Stage]);

        AppendCsvRecord(
            csv,
            ["Status", report.Filters.Status]);

        AppendCsvRecord(
            csv,
            ["Exported rows", report.Rows.Count]);

        csv.Append("\r\n");

        // Preserve the exact authorized column order.
        AppendCsvRecord(
            csv,
            report.Columns.Select(
                column => (object?)column.Label));

        foreach (var row in report.Rows)
        {
            cancellationToken.ThrowIfCancellationRequested();

            AppendCsvRecord(
                csv,
                report.Columns.Select(
                    column => row[column.Key]));
        }

        // UTF-8 BOM improves compatibility with
        // spreadsheet applications and Unicode names.
        var encoding = new UTF8Encoding(
            encoderShouldEmitUTF8Identifier: true);

        var preamble = encoding.GetPreamble();

        var payload = encoding.GetBytes(
            csv.ToString());

        var content = new byte[
            preamble.Length + payload.Length];

        Buffer.BlockCopy(
            preamble,
            0,
            content,
            0,
            preamble.Length);

        Buffer.BlockCopy(
            payload,
            0,
            content,
            preamble.Length,
            payload.Length);

        var timestamp = report.AsOfUtc.ToString(
            "yyyyMMdd-HHmmss",
            CultureInfo.InvariantCulture);

        var fileName =
            $"nexahr-{report.ReportType}-{report.Projection}-{timestamp}.csv";

        return Ok(new ReportExportResponse
        {
            Content = content,
            ContentType = "text/csv; charset=utf-8",
            FileName = fileName,
            ReportType = report.ReportType,
            Projection = report.Projection,
            AsOfUtc = report.AsOfUtc,
            TimeZone = report.TimeZone,
            Filters = report.Filters,
            ExportedRowCount = report.Rows.Count
        });
    }

    private static void AppendCsvRecord(
        StringBuilder builder,
        IEnumerable<object?> values)
    {
        builder.Append(
            string.Join(
                ",",
                values.Select(EscapeCsvCell)));

        builder.Append("\r\n");
    }

    private static string EscapeCsvCell(
        object? value)
    {
        var text = value switch
        {
            null => string.Empty,

            DateOnly date =>
                date.ToString(
                    "yyyy-MM-dd",
                    CultureInfo.InvariantCulture),

            DateTime timestamp =>
                DateTime.SpecifyKind(
                    timestamp,
                    DateTimeKind.Utc)
                .ToString(
                    "O",
                    CultureInfo.InvariantCulture),

            DateTimeOffset timestamp =>
                timestamp.ToUniversalTime()
                    .ToString(
                        "O",
                        CultureInfo.InvariantCulture),

            bool boolean =>
                boolean ? "true" : "false",

            IFormattable formattable =>
                formattable.ToString(
                    null,
                    CultureInfo.InvariantCulture)
                ?? string.Empty,

            _ => value.ToString() ?? string.Empty
        };

        // Prevent spreadsheet formula injection.
        // Apply to textual values, not trusted numeric
        // values or typed dates.
        if (value is string &&
            RequiresCsvFormulaProtection(text))
        {
            text = "'" + text;
        }

        // Quote every field and escape embedded quotes.
        return "\"" +
            text.Replace("\"", "\"\"") +
            "\"";
    }

    private static bool RequiresCsvFormulaProtection(
        string value)
    {
        if (string.IsNullOrEmpty(value))
        {
            return false;
        }

        if (value[0] is '\t' or '\r' or '\n')
        {
            return true;
        }

        // Detect formulas concealed behind leading
        // whitespace, control or format characters.
        var index = 0;

        while (index < value.Length &&
            (char.IsWhiteSpace(value[index]) ||
             char.IsControl(value[index]) ||
             char.GetUnicodeCategory(value[index]) ==
                UnicodeCategory.Format))
        {
            index++;
        }

        if (index == value.Length)
        {
            return false;
        }

        return value[index] is
            '=' or '+' or '-' or '@' or
            '\uFF1D' or '\uFF0B' or
            '\uFF0D' or '\uFF20';
    }
}
