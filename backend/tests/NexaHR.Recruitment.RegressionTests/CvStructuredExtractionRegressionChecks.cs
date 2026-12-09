using NexaHR.Infrastructure.Services.CvExtractions;
using NexaHR.Application.Validation.CvReviews;

internal static class CvStructuredExtractionRegressionChecks
{
    public static (string Name, Action Run)[] Tests =>
    [
        ("V3 extracts section-based skills and education",
            SectionBasedCv),

        ("V3 preserves explicit-label extraction",
            ExplicitLabels),

        ("V3 prevents duplicate skills",
            DuplicateSkills),

        ("V3 does not treat projects as employment",
            ProjectIsolation),

        ("V3 leaves ambiguous names and missing values unknown",
            MissingValues),

        ("V3 does not invent invalid education dates",
            InvalidDates),

        ("V3 supports paragraph-based source evidence",
            ParagraphEvidence),

        ("V3 preserves skill and evidence limits",
            ValidationLimits),

        ("V3 respects cancellation",
            Cancellation),

        ("V3 stops collecting skills at other sections",
            SectionBoundary),

        ("V3 preserves uppercase candidate names",
            UppercaseName),

        ("V3 preserves uppercase qualifications",
            UppercaseQualification),

        ("V3 preserves distinct education institutions",
            DistinctInstitutions),

        ("V3 stops at publication sections",
            PublicationBoundary),

        ("V3 preserves uppercase institutions",
            UppercaseInstitution),

        ("V3 deduplicates identical education records",
            IdenticalEducation),

        ("V3 stops at unknown multiword headings",
            UnknownHeadingBoundary),

        ("V3 accepts empty input without invented values",
            EmptyInput)
    ];

    private static CvStructuredExtractionResult Parse(
        string text)
    {
        var result = new CvStructuredFieldExtractorV3()
            .Extract(
                [new CvTextSegment(text, 1, null)],
                CancellationToken.None);

        Require(
            CvStructuredValuesValidator
                .ValidateDraft(result.Values).Count == 0,
            "Invalid structured values.");

        Require(
            CvReviewMetadataValidator.ValidateEvidence(
                result.Values, result.Evidence).Count == 0,
            "Invalid evidence.");

        return result;
    }

    private static void SectionBasedCv()
    {
        var result = Parse("""
            Alex Silva
            Graduate Software Engineer
            alex@example.test

            PROFESSIONAL SUMMARY
            Academic project experience.

            TECHNICAL SKILLS
            Backend: C#, ASP.NET Core, REST API
            Frontend: Angular, TypeScript
            Database: SQL Server
            Tools: Git

            EDUCATION
            Bachelor of Information Technology
            Example University | 2020-2024

            ACADEMIC PROJECTS
            Employee Management Application
            Developed REST API endpoints.
            """);

        var values = result.Values;

        Require(values.FullName == "Alex Silva",
            "Header name missing.");

        Require(values.Email == "alex@example.test",
            "Email missing.");

        Require(values.PhoneNumber is null,
            "Phone must remain unknown.");

        Require(values.Skills.Count == 7,
            "Expected seven distinct skills.");

        Require(values.Education.Count == 1,
            "Expected one education record.");

        var education = values.Education[0];

        Require(
            education.Qualification ==
                "Bachelor of Information Technology" &&
            education.Institution == "Example University" &&
            education.StartYear == 2020 &&
            education.EndYear == 2024,
            "Incorrect education values.");

        Require(values.Experience.Count == 0,
            "Academic project became employment.");

        Require(result.Evidence.Any(e =>
            e.Field == "education.startYear" &&
            e.PageNumber == 1),
            "Missing education source evidence.");
    }

    private static void ExplicitLabels()
    {
        const string text = """
            Name: Alex Silva
            Email: alex@example.test
            Skills: C#, SQL Server
            Education: BICT
            Job Title: Software Engineer
            """;

        var segments = new[]
        {
            new CvTextSegment(text, 1, null)
        };

        var oldResult =
            new CvStructuredFieldExtractorV2()
                .Extract(segments, CancellationToken.None);

        var newResult = Parse(text);

        Require(
            oldResult.Values.FullName ==
                newResult.Values.FullName &&
            oldResult.Values.Email ==
                newResult.Values.Email &&
            oldResult.Values.Skills.SequenceEqual(
                newResult.Values.Skills) &&
            oldResult.Values.Education.Count ==
                newResult.Values.Education.Count &&
            oldResult.Values.Experience.Count ==
                newResult.Values.Experience.Count,
            "Explicit-label compatibility failed.");
    }

    private static void DuplicateSkills()
    {
        var result = Parse("""
            Skills: C#, Angular

            TECHNICAL SKILLS
            Backend: c#, SQL Server
            Frontend: angular, TypeScript
            """);

        Require(result.Values.Skills.Count == 4,
            "Duplicate skill was retained.");
    }

    private static void ProjectIsolation()
    {
        var result = Parse("""
            ACADEMIC PROJECTS
            STUDENT MANAGEMENT APPLICATION
            Job Title: Project Developer
            Position: Team Leader

            WORK EXPERIENCE
            Job Title: Software Engineer
            """);

        Require(
            result.Values.Experience.Count == 1 &&
            result.Values.Experience[0].JobTitle ==
                "Software Engineer",
            "Project role became employment.");
    }

    private static void MissingValues()
    {
        var result = Parse("""
            Software Engineer
            example@example.test

            PROFESSIONAL SUMMARY
            Interested in technology.
            """);

        Require(
            result.Values.FullName is null &&
            result.Values.PhoneNumber is null &&
            result.Values.Skills.Count == 0 &&
            result.Values.Education.Count == 0 &&
            result.Values.Experience.Count == 0,
            "Unknown information was invented.");
    }

    private static void InvalidDates()
    {
        var result = Parse("""
            EDUCATION
            Bachelor of Information Technology
            Example University | 2025-2020
            """);

        Require(result.Values.Education.Count == 1,
            "Qualification missing.");

        var item = result.Values.Education[0];

        Require(
            item.StartYear is null &&
            item.EndYear is null,
            "Invalid date range was retained.");
    }

    private static void ParagraphEvidence()
    {
        var segments = new[]
        {
            new CvTextSegment("EDUCATION", null, 1),
            new CvTextSegment(
                "Bachelor of Information Technology",
                null, 2),
            new CvTextSegment(
                "Example University | 2020-2024",
                null, 3)
        };

        var result = new CvStructuredFieldExtractorV3()
            .Extract(segments, CancellationToken.None);

        Require(
            result.Values.Education.Count == 1 &&
            result.Values.Education[0].Institution ==
                "Example University",
            "Paragraph education extraction failed.");

        Require(result.Evidence.Any(e =>
            e.Field == "education.qualification" &&
            e.ParagraphNumber == 2 &&
            e.PageNumber is null),
            "Incorrect qualification evidence.");

        Require(result.Evidence.Any(e =>
            e.Field == "education.institution" &&
            e.ParagraphNumber == 3 &&
            e.PageNumber is null),
            "Incorrect institution evidence.");
    }

    private static void ValidationLimits()
    {
        var count =
            CvStructuredValuesValidator.MaxSkills + 20;

        var skills = string.Join(", ",
            Enumerable.Range(1, count)
                .Select(i => $"Technology{i}"));

        var result = Parse(
            "TECHNICAL SKILLS\nTools: " + skills);

        Require(
            result.Values.Skills.Count ==
                CvStructuredValuesValidator.MaxSkills,
            "Skill limit was not enforced.");

        Require(
            result.Evidence.Count <=
                CvReviewMetadataValidator.MaxEvidenceReferences,
            "Evidence limit exceeded.");
    }

    private static void Cancellation()
    {
        using var source =
            new CancellationTokenSource();

        source.Cancel();

        try
        {
            new CvStructuredFieldExtractorV3()
                .Extract(
                    [new CvTextSegment(
                        "Skills: C#", 1, null)],
                    source.Token);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        throw new InvalidOperationException(
            "Cancellation was ignored.");
    }

    private static void SectionBoundary()
    {
        var result = Parse("""
            TECHNICAL SKILLS
            Backend: C#, ASP.NET Core

            PROFESSIONAL STRENGTHS
            Communication, Teamwork

            LANGUAGES
            English, Tamil

            ACADEMIC PROJECTS
            Tools: Postman, Git
            """);

        Require(
            result.Values.Skills.SequenceEqual(
                new[] { "C#", "ASP.NET Core" }),
            "Unrelated section became technical skills.");
    }


    private static void UppercaseName()
    {
        var result = Parse("""
            ALEX SILVA
            Graduate Software Engineer
            alex@example.test
            """);

        Require(
            result.Values.FullName == "ALEX SILVA",
            "Uppercase name was discarded.");

        Require(result.Evidence.Any(e =>
            e.Field == "fullName" &&
            e.PageNumber == 1),
            "Name evidence missing.");
    }

    private static void UppercaseQualification()
    {
        var result = Parse("""
            EDUCATION
            BACHELOR OF INFORMATION TECHNOLOGY
            Example University | 2020-2024
            """);

        Require(
            result.Values.Education.Count == 1,
            "Uppercase qualification was discarded.");

        var item = result.Values.Education[0];

        Require(
            item.Qualification ==
                "BACHELOR OF INFORMATION TECHNOLOGY" &&
            item.Institution == "Example University" &&
            item.StartYear == 2020 &&
            item.EndYear == 2024,
            "Incorrect uppercase education values.");
    }

    private static void DistinctInstitutions()
    {
        var result = Parse("""
            EDUCATION
            Diploma in Information Technology
            First College | 2020-2021
            Diploma in Information Technology
            Second College | 2022-2023
            """);

        Require(
            result.Values.Education.Count == 2,
            "Distinct education records were merged.");

        Require(
            result.Values.Education[0].Institution ==
                "First College" &&
            result.Values.Education[1].Institution ==
                "Second College",
            "Education institution mismatch.");

        Require(
            result.Values.Education[0].StartYear == 2020 &&
            result.Values.Education[0].EndYear == 2021 &&
            result.Values.Education[1].StartYear == 2022 &&
            result.Values.Education[1].EndYear == 2023,
            "Education dates were mixed.");

        Require(result.Evidence.Any(e =>
            e.Field == "education.institution" &&
            e.ItemIndex == 1),
            "Second institution evidence missing.");
    }

    private static void PublicationBoundary()
    {
        var result = Parse("""
            TECHNICAL SKILLS
            Backend: C#, ASP.NET Core
            PUBLICATIONS
            Tools: Git
            """);

        Require(
            result.Values.Skills.SequenceEqual(
                new[] { "C#", "ASP.NET Core" }),
            "Publication content became technical skills.");
    }

    private static void UppercaseInstitution()
    {
        var result = Parse("""
            EDUCATION
            BACHELOR OF INFORMATION TECHNOLOGY
            EXAMPLE UNIVERSITY
            """);

        Require(
            result.Values.Education.Count == 1 &&
            result.Values.Education[0].Institution ==
                "EXAMPLE UNIVERSITY",
            "Uppercase institution was discarded.");
    }

    private static void IdenticalEducation()
    {
        var result = Parse("""
            EDUCATION
            Diploma in Information Technology
            Example College | 2020-2021
            Diploma in Information Technology
            Example College | 2020-2021
            """);

        Require(
            result.Values.Education.Count == 1,
            "Identical education records were retained.");

        Require(
            result.Values.Education[0].Institution ==
                "Example College" &&
            result.Values.Education[0].StartYear == 2020 &&
            result.Values.Education[0].EndYear == 2021,
            "Deduplication damaged education values.");
    }

    private static void UnknownHeadingBoundary()
    {
        var result = Parse("""
            TECHNICAL SKILLS
            Backend: C#, ASP.NET Core
            COMMUNITY ACTIVITIES
            Tools: Git
            """);

        Require(
            result.Values.Skills.SequenceEqual(
                new[] { "C#", "ASP.NET Core" }),
            "Unknown section contaminated skills.");
    }

    private static void EmptyInput()
    {
        var result = new CvStructuredFieldExtractorV3()
            .Extract(
                Array.Empty<CvTextSegment>(),
                CancellationToken.None);

        Require(
            result.Values.FullName is null &&
            result.Values.Email is null &&
            result.Values.PhoneNumber is null &&
            result.Values.Skills.Count == 0 &&
            result.Values.Education.Count == 0 &&
            result.Values.Experience.Count == 0 &&
            result.Evidence.Count == 0,
            "Empty input produced invented information.");

        Require(
            CvStructuredValuesValidator
                .ValidateDraft(result.Values).Count == 0,
            "Empty structured values invalid.");

        Require(
            CvReviewMetadataValidator
                .ValidateEvidence(
                    result.Values,
                    result.Evidence).Count == 0,
            "Empty evidence invalid.");
    }

    private static void Require(
        bool condition,
        string message)
    {
        if (!condition)
            throw new InvalidOperationException(message);
    }
}
