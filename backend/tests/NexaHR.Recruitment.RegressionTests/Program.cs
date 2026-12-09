using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using NexaHR.Api.Controllers;
using NexaHR.Application.DTOs.Jobs;
using NexaHR.Application.DTOs.Vacancies;
using NexaHR.Application.Services.CvMatching;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;
using NexaHR.Infrastructure.Services.Vacancies;

if (args is ["--cv-storage-restrictive-umask"])
    return CvFileStorageRegressionChecks.RunRestrictiveUmaskChild();

if (args is ["--scanner-fixture", .. var fixtureArgs])
    return ClamAvScannerRegressionChecks.RunFixture(fixtureArgs);

var tests = new (string Name, Action Run)[]
{
    ("Scorecard builder maps normalized create input to the supplied revision", CreateCriteria),
    ("Input rejects invalid and excessive criteria", InvalidCriteria),
    ("Required validation rejects empty scorecards; draft validation permits omission", RequiredScorecard),
    ("Update distinguishes omitted, null, and empty scorecards", UpdateContract),
    ("Typed updates omit untouched scorecards and serialize explicit arrays", SerializeUpdateContract),
    ("Replacement predicate and builder preserve criteria outside their scope", RevisionCriteria),
    ("Scheduling query helper filters by exact revision and enforces count bounds", ScheduleCriteria),
    ("Vacancy and revision row versions are concurrency tokens", ConcurrencyTokens),
    ("Internal authorization attributes and public DTOs match the scorecard contract", ScorecardVisibility),
    ("Interview criteria leave deterministic skill matching unchanged", Matching),
};

tests = tests
    .Concat(InitialAccountSetupRegressionChecks.Tests)
    .Concat(ApplicationSubmissionRegressionChecks.Tests)
    .Concat(CvStructuredExtractionRegressionChecks.Tests)
    .ToArray();

SmtpEmailRegressionChecks.Run();

var failures = 0;
foreach (var (name, run) in tests)
{
    try
    {
        run();
        Console.WriteLine($"PASS {name}");
    }
    catch (Exception error)
    {
        failures++;
        Console.Error.WriteLine($"FAIL {name}: {error.Message}");
    }
}

Console.WriteLine($"{tests.Length - failures}/{tests.Length} regression checks passed.");
var storageFailures = CvFileStorageRegressionChecks.Run();
var scannerFailures = await ClamAvScannerRegressionChecks.RunAsync();
return failures + storageFailures + scannerFailures == 0 ? 0 : 1;

static void Require(bool condition, string message)
{
    if (!condition)
        throw new InvalidOperationException(message);
}

static T Read<T>(string json) =>
    JsonSerializer.Deserialize<T>(json, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

static void CreateCriteria()
{
    var request = Read<CreateVacancyRequest>("""
        {"interviewCriteria":[{"label":" Technical Knowledge "},{"label":"Problem Solving","weight":999.99}]}
        """);
    Require(InterviewScorecard.Validate(request.InterviewCriteria, required: false) is null,
        "Valid draft criteria were rejected.");
    var revision = Guid.NewGuid();
    var criteria = InterviewScorecard.Build(revision, request.InterviewCriteria!).ToArray();
    Require(criteria.All(c => c.VacancyRevisionId == revision &&
                              c.Kind == VacancyCriterionKinds.InterviewCriterion),
        "Criteria must belong to the exact new revision.");
    Require(criteria[0].Label == "Technical Knowledge" && criteria[0].Weight == 1 &&
            criteria[1].Weight == 999.99m, "Label normalization and weights must match the contract.");
}

static void InvalidCriteria()
{
    VacancyInterviewCriterionRequest?[]?[] cases =
    [
        null,
        [null],
        [new() { Label = "  " }],
        [new() { Label = new string('a', 201) }],
        [new() { Label = "Technical" }, new() { Label = " technical " }],
        [new() { Label = "Technical", Weight = -1 }],
        [new() { Label = "Technical", Weight = 1000 }],
        [new() { Label = "Technical", Weight = 1.001m }],
        Enumerable.Range(1, 101).Select(i => new VacancyInterviewCriterionRequest { Label = $"Item {i}" }).ToArray(),
    ];

    foreach (var (criteria, index) in cases.Select((value, index) => (value, index)))
        Require(InterviewScorecard.Validate(criteria, required: false) is not null,
            $"Invalid criteria case {index + 1} passed validation.");

    var valid = Enumerable.Range(1, 100)
        .Select(i => new VacancyInterviewCriterionRequest { Label = new string('a', 197) + i, Weight = 0 })
        .ToArray();
    Require(InterviewScorecard.Validate(valid, required: true) is null,
        "A scorecard with 100 criteria, a 200-character label and zero weights must be accepted.");
}

static void RequiredScorecard()
{
    var legacyDraft = Read<CreateVacancyRequest>("{}");
    Require(InterviewScorecard.Validate(legacyDraft.InterviewCriteria, required: false) is null,
        "A draft without a scorecard must remain saveable.");
    Require(InterviewScorecard.Validate(legacyDraft.InterviewCriteria, required: true) is not null,
        "Submission, approval, and publication require a populated scorecard.");
}

static void UpdateContract()
{
    var omitted = Read<UpdateVacancyRequest>("{}");
    var explicitNull = Read<UpdateVacancyRequest>("""{"interviewCriteria":null}""");
    var empty = Read<UpdateVacancyRequest>("""{"interviewCriteria":[]}""");
    Require(!omitted.HasInterviewCriteria, "Omission must keep the previous scorecard.");
    Require(explicitNull.HasInterviewCriteria &&
            InterviewScorecard.Validate(explicitNull.InterviewCriteria, required: false) is not null,
        "Explicit null must fail validation.");
    Require(empty.HasInterviewCriteria && empty.InterviewCriteria?.Count == 0,
        "An empty array must request removal of all draft interview criteria.");
}

static void SerializeUpdateContract()
{
    var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
    var request = new UpdateVacancyRequest();
    using var omitted = JsonDocument.Parse(JsonSerializer.Serialize(request, options));
    Require(!omitted.RootElement.TryGetProperty("interviewCriteria", out _) &&
            !omitted.RootElement.TryGetProperty("hasInterviewCriteria", out _),
        "Untouched criteria and the internal presence flag must be absent from update JSON.");

    request.InterviewCriteria = [];
    var empty = Read<UpdateVacancyRequest>(JsonSerializer.Serialize(request, options));
    Require(empty.HasInterviewCriteria && empty.InterviewCriteria?.Count == 0,
        "An explicit empty scorecard must survive serialization.");

    request.InterviewCriteria = [new() { Label = "Technical Knowledge", Weight = 1.25m }];
    var populated = Read<UpdateVacancyRequest>(JsonSerializer.Serialize(request, options));
    Require(populated.HasInterviewCriteria && populated.InterviewCriteria is
        [{ Label: "Technical Knowledge", Weight: 1.25m }],
        "A populated scorecard must survive serialization.");
}

static void RevisionCriteria()
{
    var approved = Guid.NewGuid();
    var draft = Guid.NewGuid();
    var historical = new VacancyCriterion
    {
        VacancyRevisionId = approved, Kind = VacancyCriterionKinds.InterviewCriterion, Label = "Existing"
    };
    var flag = new VacancyCriterion { Kind = VacancyCriterionKinds.ReviewFlag, Label = "Internal flag" };
    var replacement = InterviewScorecard.Build(draft, [new() { Label = "Revised" }]).Single();

    Require(!VacancyService.ReplacesCriterion(historical, false) &&
            VacancyService.ReplacesCriterion(historical, true) &&
            !VacancyService.ReplacesCriterion(flag, false) && !VacancyService.ReplacesCriterion(flag, true),
        "Only an explicit scorecard replacement may discard old interview criteria from the edit scope.");
    Require(replacement.VacancyRevisionId == draft && replacement.Id != historical.Id &&
            historical.VacancyRevisionId == approved && historical.Label == "Existing",
        "Replacement criteria must be new rows on the draft revision.");
}

static void ScheduleCriteria()
{
    var original = Guid.NewGuid();
    var newer = Guid.NewGuid();
    VacancyCriterion[] criteria =
    [
        new() { VacancyRevisionId = original, Kind = VacancyCriterionKinds.RequiredSkill },
        new() { VacancyRevisionId = newer, Kind = VacancyCriterionKinds.InterviewCriterion },
    ];
    Require(!InterviewScorecard.HasSupportedCount(InterviewScorecard.ForRevision(criteria.AsQueryable(), original).Count()),
        "A newer revision cannot supply a missing scorecard for an older application.");
    Require(InterviewScorecard.HasSupportedCount(InterviewScorecard.ForRevision(criteria.AsQueryable(), newer).Count()),
        "A valid scorecard on the application revision must satisfy scheduling.");
    Require(InterviewScorecard.HasSupportedCount(100) && !InterviewScorecard.HasSupportedCount(101),
        "Scheduling must enforce its upper bound.");

    using var context = new NexaHRDbContext(new DbContextOptionsBuilder<NexaHRDbContext>().UseSqlServer().Options);
    var sql = InterviewScorecard.ForRevision(context.VacancyCriteria, original).ToQueryString();
    Require(sql.Contains("[VacancyRevisionId] =") && sql.Contains("[Kind] = N'InterviewCriterion'"),
        "SQL Server must translate both filters.");
}

static void ConcurrencyTokens()
{
    using var context = new NexaHRDbContext(new DbContextOptionsBuilder<NexaHRDbContext>().UseSqlServer().Options);
    Require(context.Model.FindEntityType(typeof(Vacancy))?.FindProperty(nameof(Vacancy.RowVersion))?.IsConcurrencyToken == true &&
            context.Model.FindEntityType(typeof(VacancyRevision))?.FindProperty(nameof(VacancyRevision.RowVersion))?.IsConcurrencyToken == true,
        "Vacancy and revision updates must use both row versions.");
}

static void ScorecardVisibility()
{
    foreach (var name in new[] { nameof(VacanciesController.GetVacancyDetails), nameof(VacanciesController.GetRevisionHistory) })
    {
        var roles = typeof(VacanciesController).GetMethod(name)?.GetCustomAttribute<AuthorizeAttribute>()?.Roles;
        Require(roles == $"{AppRoles.HRManager},{AppRoles.CEO}", $"Unexpected roles on {name}.");
    }

    var criterion = new VacancyCriterionResponse { Kind = VacancyCriterionKinds.InterviewCriterion, Label = "Private" };
    Require(JsonSerializer.Serialize(new VacancyDetailsResponse { Criteria = [criterion] }).Contains("Private") &&
            JsonSerializer.Serialize(new VacancyRevisionHistoryItemResponse { Criteria = [criterion] }).Contains("Private"),
        "Authorized details and history must expose the scorecard.");
    foreach (var json in new[] { JsonSerializer.Serialize(new PublicJobDetailsResponse()), JsonSerializer.Serialize(new PublicJobListItemResponse()) })
        Require(!json.Contains("Criteria", StringComparison.OrdinalIgnoreCase), "Public careers exposed a criteria collection.");
}

static void Matching()
{
    VacancyCriterion[] skills =
    [
        new() { Kind = VacancyCriterionKinds.RequiredSkill, Label = "C#", Weight = 2 },
        new() { Kind = VacancyCriterionKinds.PreferredSkill, Label = "SQL", Weight = 1 },
    ];
    var engine = new RuleBasedMatchingEngine();
    var match = engine.Calculate([.. skills,
        new() { Kind = VacancyCriterionKinds.InterviewCriterion, Label = "C#", Weight = 999.99m },
        new() { Kind = VacancyCriterionKinds.ReviewFlag, Label = "SQL", Weight = 0 }],
        ["C#"], []);
    Require(match.MatchedWeight == 2 && match.TotalWeight == 3 && match.Score == 66.67m && match.Evidence.Count == 2,
        "Only deterministic required and preferred skill weights may affect matching.");
}
