using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexaHR.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CalendarEffectiveDateRevision : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_CalendarPolicyVersions_EffectiveFrom",
                table: "CalendarPolicyVersions");

            migrationBuilder.CreateIndex(
                name: "IX_CalendarPolicyVersions_EffectiveFrom_VersionNumber",
                table: "CalendarPolicyVersions",
                columns: new[] { "EffectiveFrom", "VersionNumber" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_CalendarPolicyVersions_EffectiveFrom_VersionNumber",
                table: "CalendarPolicyVersions");

            migrationBuilder.CreateIndex(
                name: "IX_CalendarPolicyVersions_EffectiveFrom",
                table: "CalendarPolicyVersions",
                column: "EffectiveFrom",
                unique: true);
        }
    }
}
