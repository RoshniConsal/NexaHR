using System.Text.RegularExpressions;
using NexaHR.Application.DTOs.CvReviews;
using NexaHR.Application.Validation.CvReviews;

namespace NexaHR.Infrastructure.Services.CvExtractions;

public sealed class CvStructuredFieldExtractorV3
{
    public const string ParserVersion = "nexahr-text-v3";

    private enum Section
    {
        Other,
        Skills,
        Education,
        Experience,
        Projects
    }

    private sealed record SourceLine(
        string Text,
        CvTextSegment Source,
        Section Section);

    private static readonly TimeSpan RegexTimeout =
        TimeSpan.FromSeconds(1);

    private static readonly Regex NamePattern = new(
        @"^\p{L}[\p{L}\p{M}'’.-]*(?: +\p{L}[\p{L}\p{M}'’.-]*){0,4}$",
        RegexOptions.CultureInvariant,
        RegexTimeout);

    private static readonly Regex NonNamePattern = new(
        @"\b(resume|curriculum|vitae|profile|candidate|engineer|developer|manager|student|graduate|consultant|analyst|designer|specialist|assistant|director|university|company|skills|experience|education|contact|reference|summary)\b",
        RegexOptions.IgnoreCase |
        RegexOptions.CultureInvariant,
        RegexTimeout);

    private static readonly Regex QualificationPattern = new(
        @"^(?:Bachelor(?:'s)?|Master(?:'s)?|Doctor(?:ate)?|Ph\.?D\.?|B\.?Sc\.?|M\.?Sc\.?|B\.?Eng\.?|M\.?Eng\.?|BICT|BBA|MBA|Diploma|Higher National Diploma|HND|Associate Degree)(?:\s|$|\()",
        RegexOptions.IgnoreCase |
        RegexOptions.CultureInvariant,
        RegexTimeout);

    private static readonly Regex InstitutionPattern = new(
        @"\b(university|college|institute|polytechnic|academy|school)\b",
        RegexOptions.IgnoreCase |
        RegexOptions.CultureInvariant,
        RegexTimeout);

    private static readonly Regex EducationDates = new(
        @"^(?<institution>.+?)\s*\|\s*(?<start>[0-9]{4})\s*[-–—]\s*(?<end>[0-9]{4}|present|current|ongoing)$",
        RegexOptions.IgnoreCase |
        RegexOptions.CultureInvariant,
        RegexTimeout);

    private static readonly HashSet<string> SkillCategories =
        new(StringComparer.OrdinalIgnoreCase)
        {
            "Skills",
            "Technical Skills",
            "Core Skills",
            "Professional Skills",
            "Technical Competencies",
            "Technologies",
            "Backend",
            "Back-end",
            "Frontend",
            "Front-end",
            "Database",
            "Databases",
            "Tools",
            "Frameworks",
            "Programming Languages",
            "Languages",
            "Development Tools",
            "Version Control",
            "Cloud",
            "DevOps",
            "Testing",
            "Web Technologies",
            "Operating Systems",
            "Soft Skills"
        };

    public CvStructuredExtractionResult Extract(
        IReadOnlyList<CvTextSegment> segments,
        CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(segments);
        cancellationToken.ThrowIfCancellationRequested();

        var lines = ReadLines(
            segments, cancellationToken);

        // Preserve explicit-label extraction while preventing
        // academic/project labels from becoming employment.
        var legacySegments = lines
            .Where(line => line.Section != Section.Projects)
            .Select(line => new CvTextSegment(
                line.Text,
                line.Source.PageNumber,
                line.Source.ParagraphNumber))
            .ToArray();

        var baseline = new CvStructuredFieldExtractorV2()
            .Extract(legacySegments, cancellationToken);

        var original = baseline.Values;
        var fullName = original.FullName;

        var skills = original.Skills.ToList();
        var education = original.Education.ToList();
        var experience = original.Experience.ToList();
        var evidence = baseline.Evidence.ToList();

        var seenSkills = new HashSet<string>(
            skills, StringComparer.OrdinalIgnoreCase);

        if (fullName is null &&
            lines.Count > 0 &&
            HasEvidenceRoom(evidence, 1))
        {
            var header = lines[0];
            var name = TryReadHeaderName(
                lines, original.Email);

            if (name is not null &&
                Valid(new CvStructuredValues
                {
                    FullName = name
                }))
            {
                fullName = name;

                evidence.Add(CreateEvidence(
                    "fullName", null, header.Source));
            }
        }

        for (var index = 0; index < lines.Count; index++)
        {
            cancellationToken.ThrowIfCancellationRequested();

            var line = lines[index];

            if (line.Section == Section.Skills)
            {
                foreach (var skill in ReadSkills(line.Text))
                {
                    cancellationToken
                        .ThrowIfCancellationRequested();

                    if (skills.Count >=
                        CvStructuredValuesValidator.MaxSkills ||
                        !HasEvidenceRoom(evidence, 1))
                        break;

                    if (!Valid(new CvStructuredValues
                    {
                        Skills = [skill]
                    }))
                        continue;

                    if (!seenSkills.Add(skill))
                        continue;

                    var itemIndex = skills.Count;
                    skills.Add(skill);

                    evidence.Add(CreateEvidence(
                        "skills",
                        itemIndex,
                        line.Source));
                }
            }

            if (line.Section != Section.Education ||
                !QualificationPattern.IsMatch(line.Text) ||
                education.Count >=
                    CvStructuredValuesValidator.MaxEducationRecords)
                continue;

            var qualification = line.Text;

            var item = new CvEducationValue
            {
                Qualification = qualification
            };

            SourceLine? institutionLine = null;

            if (index + 1 < lines.Count)
            {
                var next = lines[index + 1];

                if (next.Section == Section.Education &&
                    SameSourceArea(line.Source, next.Source) &&
                    !QualificationPattern.IsMatch(next.Text) &&
                    InstitutionPattern.IsMatch(next.Text))
                {
                    var institution = next.Text;
                    int? startYear = null;
                    int? endYear = null;
                    bool? ongoing = null;

                    var dates = EducationDates.Match(
                        institution);

                    if (dates.Success)
                    {
                        institution = dates
                            .Groups["institution"]
                            .Value.Trim();

                        startYear = int.Parse(
                            dates.Groups["start"].Value,
                            System.Globalization
                                .CultureInfo.InvariantCulture);

                        if (int.TryParse(
                            dates.Groups["end"].Value,
                            out var end))
                        {
                            endYear = end;
                        }
                        else
                        {
                            ongoing = true;
                        }
                    }

                    // Unknown date formats are not guessed.
                    if (!institution.Contains('|'))
                    {
                        var detailed = new CvEducationValue
                        {
                            Qualification = qualification,
                            Institution = institution,
                            StartYear = startYear,
                            EndYear = endYear,
                            IsOngoing = ongoing
                        };

                        if (Valid(new CvStructuredValues
                        {
                            Education = [detailed]
                        }))
                        {
                            item = detailed;
                            institutionLine = next;
                        }
                        else
                        {
                            var withoutDates =
                                new CvEducationValue
                                {
                                    Qualification =
                                        qualification,
                                    Institution = institution
                                };

                            if (Valid(new CvStructuredValues
                            {
                                Education = [withoutDates]
                            }))
                            {
                                item = withoutDates;
                                institutionLine = next;
                            }
                        }
                    }
                }
            }

            if (!Valid(new CvStructuredValues
            {
                Education = [item]
            }))
                continue;

            if (education.Any(existing =>
                string.Equals(
                    existing.Qualification,
                    item.Qualification,
                    StringComparison.OrdinalIgnoreCase) &&
                (existing.Institution is null ||
                 item.Institution is null ||
                 (string.Equals(
                      existing.Institution,
                      item.Institution,
                      StringComparison.OrdinalIgnoreCase) &&
                  existing.StartYear == item.StartYear &&
                  existing.EndYear == item.EndYear &&
                  existing.IsOngoing == item.IsOngoing))))
                continue;

            var requiredEvidence = 1
                + (item.Institution is null ? 0 : 1)
                + (item.StartYear.HasValue ? 1 : 0)
                + (item.EndYear.HasValue ? 1 : 0)
                + (item.IsOngoing.HasValue ? 1 : 0);

            if (!HasEvidenceRoom(
                evidence, requiredEvidence))
                continue;

            var educationIndex = education.Count;

            education.Add(item);

            evidence.Add(CreateEvidence(
                "education.qualification",
                educationIndex,
                line.Source));

            if (institutionLine is not null)
            {
                var source = institutionLine.Source;

                evidence.Add(CreateEvidence(
                    "education.institution",
                    educationIndex,
                    source));

                if (item.StartYear.HasValue)
                    evidence.Add(CreateEvidence(
                        "education.startYear",
                        educationIndex, source));

                if (item.EndYear.HasValue)
                    evidence.Add(CreateEvidence(
                        "education.endYear",
                        educationIndex, source));

                if (item.IsOngoing.HasValue)
                    evidence.Add(CreateEvidence(
                        "education.isOngoing",
                        educationIndex, source));
            }
        }

        var values = new CvStructuredValues
        {
            SchemaVersion = original.SchemaVersion,
            FullName = fullName,
            Email = original.Email,
            PhoneNumber = original.PhoneNumber,
            Skills = skills.AsReadOnly(),
            Education = education.AsReadOnly(),
            Experience = experience.AsReadOnly()
        };

        if (!Valid(values))
            throw new InvalidDataException(
                "Invalid V3 extracted values.");

        if (CvReviewMetadataValidator
                .ValidateEvidence(values, evidence)
                .Count != 0)
            throw new InvalidDataException(
                "Invalid V3 extraction evidence.");

        return new CvStructuredExtractionResult(
            values, evidence.AsReadOnly());
    }

    private static List<SourceLine> ReadLines(
        IReadOnlyList<CvTextSegment> segments,
        CancellationToken cancellationToken)
    {
        var result = new List<SourceLine>();
        var section = Section.Other;

        foreach (var segment in segments)
        {
            cancellationToken.ThrowIfCancellationRequested();

            foreach (var raw in segment.Text.Split('\n'))
            {
                cancellationToken.ThrowIfCancellationRequested();

                var line = raw.Trim();

                if (string.IsNullOrWhiteSpace(line))
                    continue;

                if (TrySection(line, out var next))
                {
                    section = next;
                    continue;
                }

                // Unknown uppercase headings terminate
                // skill/education collection conservatively.
                var isPossibleHeaderName =
                    result.Count == 0 &&
                    section == Section.Other &&
                    NamePattern.IsMatch(line) &&
                    !NonNamePattern.IsMatch(line);

                var isEducationContent =
                    section == Section.Education &&
                    (QualificationPattern.IsMatch(line) ||
                     InstitutionPattern.IsMatch(line));

                if (section != Section.Projects &&
                    !isPossibleHeaderName &&
                    !isEducationContent &&
                    IsUnknownHeading(line))
                {
                    section = Section.Other;
                    continue;
                }

                result.Add(new SourceLine(
                    line, segment, section));
            }
        }

        return result;
    }

    private static bool TrySection(
        string line,
        out Section section)
    {
        var heading = line
            .TrimEnd(':')
            .Trim()
            .ToLowerInvariant();

        section = heading switch
        {
            "skills" or
            "technical skills" or
            "core skills" or
            "professional skills" or
            "technical competencies" or
            "technologies" or
            "technical proficiencies"
                => Section.Skills,

            "education" or
            "academic qualifications" or
            "educational qualifications" or
            "academic background"
                => Section.Education,

            "experience" or
            "work experience" or
            "employment history" or
            "professional experience" or
            "work history"
                => Section.Experience,

            "projects" or
            "academic projects" or
            "personal projects" or
            "university projects" or
            "project experience"
                => Section.Projects,

            "professional summary" or
            "summary" or
            "career objective" or
            "objective" or
            "profile" or
            "about me" or
            "professional strengths" or
            "strengths" or
            "languages" or
            "certifications" or
            "achievements" or
            "publications" or
            "research" or
            "research publications" or
            "patents" or
            "volunteering" or
            "volunteer experience" or
            "memberships" or
            "conferences" or
            "workshops" or
            "awards" or
            "interests" or
            "hobbies" or
            "references" or
            "contact" or
            "contact information" or
            "personal details"
                => Section.Other,

            _ => (Section)(-1)
        };

        return (int)section >= 0;
    }

    private static bool IsUnknownHeading(string line)
    {
        if (line.Length > 60 ||
            !line.Contains(' ') ||
            line.Any(c => !char.IsLetter(c) && c != ' '))
            return false;

        return line.Any(char.IsLetter) &&
               line.All(c =>
                   !char.IsLetter(c) ||
                   char.IsUpper(c));
    }

    private static string? TryReadHeaderName(
        IReadOnlyList<SourceLine> lines,
        string? email)
    {
        if (string.IsNullOrWhiteSpace(email))
            return null;

        if (lines[0].Section != Section.Other)
            return null;

        // Require nearby contact evidence.
        if (!lines.Take(8).Any(line =>
            line.Text.Contains(
                email, StringComparison.OrdinalIgnoreCase)))
            return null;

        var name = lines[0].Text;
        var hasCandidateLabel = false;

        var separator = name.IndexOf(
            " - ", StringComparison.Ordinal);

        if (separator > 0)
        {
            var suffix = name[(separator + 3)..].Trim();

            hasCandidateLabel =
                suffix.Equals(
                    "Candidate",
                    StringComparison.OrdinalIgnoreCase) ||
                suffix.Equals(
                    "Sample Candidate",
                    StringComparison.OrdinalIgnoreCase);

            if (!hasCandidateLabel)
                return null;

            name = name[..separator].Trim();
        }

        if (name.Length > 100 ||
            !NamePattern.IsMatch(name) ||
            NonNamePattern.IsMatch(name))
            return null;

        // A single unlabelled word is too ambiguous.
        if (!name.Contains(' ') && !hasCandidateLabel)
            return null;

        return name;
    }

    private static IEnumerable<string> ReadSkills(
        string line)
    {
        var separator = line.IndexOf(':');

        var isBullet =
            line.StartsWith('•') ||
            line.StartsWith("- ") ||
            line.StartsWith("– ");

        var content = line;

        if (separator > 0)
        {
            var category = line[..separator].Trim();

            if (!SkillCategories.Contains(category))
                yield break;

            content = line[(separator + 1)..];
        }
        else if (!isBullet &&
                 !line.Contains(',') &&
                 !line.Contains(';') &&
                 !line.Contains('|'))
        {
            yield break;
        }

        foreach (var raw in content.Split(
            [',', ';', '|'],
            StringSplitOptions.RemoveEmptyEntries))
        {
            var skill = raw.Trim()
                .TrimStart('•', '-', '–')
                .Trim();

            if (skill.Length == 0 ||
                skill.Length >
                    CvStructuredValuesValidator.MaxSkillLength ||
                skill.Any(char.IsControl) ||
                !skill.Any(char.IsLetter) ||
                skill.Contains('@') ||
                skill.Contains(':') ||
                skill.EndsWith('.') ||
                skill.Split(
                    ' ',
                    StringSplitOptions.RemoveEmptyEntries)
                    .Length > 6)
                continue;

            yield return skill;
        }
    }

    private static bool SameSourceArea(
        CvTextSegment first,
        CvTextSegment second)
    {
        if (first.PageNumber.HasValue)
            return first.PageNumber ==
                second.PageNumber;

        if (first.ParagraphNumber.HasValue &&
            second.ParagraphNumber.HasValue)
        {
            var difference =
                (long)second.ParagraphNumber.Value -
                first.ParagraphNumber.Value;

            return difference is >= 0 and <= 2;
        }

        return false;
    }

    private static bool Valid(
        CvStructuredValues values)
        => CvStructuredValuesValidator
            .ValidateDraft(values).Count == 0;

    private static bool HasEvidenceRoom(
        List<CvFieldEvidence> evidence,
        int required)
        => evidence.Count <=
            CvReviewMetadataValidator
                .MaxEvidenceReferences - required;

    private static CvFieldEvidence CreateEvidence(
        string field,
        int? itemIndex,
        CvTextSegment segment)
        => new()
        {
            Field = field,
            ItemIndex = itemIndex,
            PageNumber = segment.PageNumber,
            ParagraphNumber = segment.ParagraphNumber
        };
}
