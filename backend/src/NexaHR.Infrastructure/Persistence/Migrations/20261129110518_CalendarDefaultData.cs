using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexaHR.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CalendarDefaultData : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {

            migrationBuilder.Sql("""
                IF NOT EXISTS (
                    SELECT 1
                    FROM dbo.CalendarPolicyVersions
                )
                BEGIN
                    INSERT INTO dbo.CalendarPolicyVersions
                    (
                        Id,
                        VersionNumber,
                        EffectiveFrom,
                        WorkingDaysMask,
                        StandardStartTime,
                        GraceMinutes,
                        BusinessTimeZone,
                        ChangeReason,
                        CreatedAtUtc,
                        CreatedByUserId
                    )
                    VALUES
                    (
                        'a81ca1e0-0000-4000-8000-000000000001',
                        1,
                        '0001-01-01',
                        62,
                        '09:00:00',
                        10,
                        'Asia/Colombo',
                        'Initial system calendar policy',
                        SYSUTCDATETIME(),
                        NULL
                    );
                END;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {

            migrationBuilder.Sql("""
                IF EXISTS (
                    SELECT 1
                    FROM dbo.CalendarPolicyVersions
                    WHERE Id =
                        'a81ca1e0-0000-4000-8000-000000000001'
                )
                BEGIN
                    THROW 50020,
                        'Default calendar rollback requires explicit review.',
                        1;
                END;
                """);
        }
    }
}
