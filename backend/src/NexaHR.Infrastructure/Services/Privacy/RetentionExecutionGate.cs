using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Privacy;

public sealed class RetentionExecutionGate
{
    private const string TestDatabase =
        "NexaHR_Awshafa_ArchiveTests";

    private readonly NexaHRDbContext _db;
    private readonly IConfiguration _configuration;
    private readonly IHostEnvironment _environment;

    public RetentionExecutionGate(
        NexaHRDbContext db,
        IConfiguration configuration,
        IHostEnvironment environment)
    {
        _db = db;
        _configuration = configuration;
        _environment = environment;
    }

    public bool IsSyntheticExecutionConfigured()
    {
        if (!_environment.IsDevelopment())
            return false;

        if (!bool.TryParse(
                _configuration[
                    "Privacy:EnableSyntheticRetentionExecution"],
                out var enabled) ||
            !enabled)
        {
            return false;
        }

        if (!_db.Database.IsSqlServer())
            return false;

        var connectionString =
            _db.Database.GetConnectionString();

        if (string.IsNullOrWhiteSpace(connectionString))
            return false;

        try
        {
            var builder =
                new SqlConnectionStringBuilder(
                    connectionString);

            return string.Equals(
                builder.InitialCatalog,
                TestDatabase,
                StringComparison.Ordinal);
        }
        catch (ArgumentException)
        {
            return false;
        }
    }

    public async Task<bool> VerifyConnectedDatabaseAsync(
        CancellationToken cancellationToken = default)
    {
        if (!IsSyntheticExecutionConfigured())
            return false;

        var connection =
            _db.Database.GetDbConnection();

        var openedHere =
            connection.State ==
            System.Data.ConnectionState.Closed;

        try
        {
            if (openedHere)
            {
                await _db.Database.OpenConnectionAsync(
                    cancellationToken);
            }

            return string.Equals(
                connection.Database,
                TestDatabase,
                StringComparison.Ordinal);
        }
        finally
        {
            if (openedHere)
            {
                await _db.Database.CloseConnectionAsync();
            }
        }
    }
}
