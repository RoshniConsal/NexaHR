using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexaHR.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class LeaveTypePolicyVersionSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                IF EXISTS (SELECT 1 FROM dbo.LeaveTypes)
                    OR EXISTS (SELECT 1 FROM dbo.LeaveRequests)
                    OR EXISTS (SELECT 1 FROM dbo.LeaveCalculationSnapshots)
                    OR EXISTS (SELECT 1 FROM dbo.LeaveEntitlements)
                BEGIN
                    THROW 50021,
                        'Existing leave data requires an explicit policy history backfill.',
                        1;
                END;
                """);

            migrationBuilder.AddColumn<Guid>(
                name: "LeaveTypePolicyVersionId",
                table: "LeaveCalculationSnapshots",
                type: "uniqueidentifier",
                nullable: false,
                defaultValue: new Guid("00000000-0000-0000-0000-000000000000"));

            migrationBuilder.CreateTable(
                name: "LeaveTypePolicyVersions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    VersionNumber = table.Column<int>(type: "int", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    NormalizedName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    IsPaid = table.Column<bool>(type: "bit", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    ChangeReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LeaveTypePolicyVersions", x => x.Id);
                    table.CheckConstraint("CK_LeaveTypePolicyVersions_ChangeReason", "LEN(LTRIM(RTRIM([ChangeReason]))) > 0");
                    table.CheckConstraint("CK_LeaveTypePolicyVersions_Name", "LEN(LTRIM(RTRIM([Name]))) > 0");
                    table.CheckConstraint("CK_LeaveTypePolicyVersions_NormalizedName", "LEN(LTRIM(RTRIM([NormalizedName]))) > 0");
                    table.CheckConstraint("CK_LeaveTypePolicyVersions_VersionNumber", "[VersionNumber] > 0");
                    table.ForeignKey(
                        name: "FK_LeaveTypePolicyVersions_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveTypePolicyVersions_LeaveTypes_LeaveTypeId",
                        column: x => x.LeaveTypeId,
                        principalTable: "LeaveTypes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_LeaveCalculationSnapshots_LeaveTypePolicyVersionId",
                table: "LeaveCalculationSnapshots",
                column: "LeaveTypePolicyVersionId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveTypePolicyVersions_CreatedByUserId",
                table: "LeaveTypePolicyVersions",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveTypePolicyVersions_LeaveTypeId_VersionNumber",
                table: "LeaveTypePolicyVersions",
                columns: new[] { "LeaveTypeId", "VersionNumber" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_LeaveCalculationSnapshots_LeaveTypePolicyVersions_LeaveTypePolicyVersionId",
                table: "LeaveCalculationSnapshots",
                column: "LeaveTypePolicyVersionId",
                principalTable: "LeaveTypePolicyVersions",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                IF EXISTS (SELECT 1 FROM dbo.LeaveTypePolicyVersions)
                    OR EXISTS (SELECT 1 FROM dbo.LeaveCalculationSnapshots)
                BEGIN
                    THROW 50022,
                        'Policy history exists. Explicit rollback review is required.',
                        1;
                END;
                """);

            migrationBuilder.DropForeignKey(
                name: "FK_LeaveCalculationSnapshots_LeaveTypePolicyVersions_LeaveTypePolicyVersionId",
                table: "LeaveCalculationSnapshots");

            migrationBuilder.DropTable(
                name: "LeaveTypePolicyVersions");

            migrationBuilder.DropIndex(
                name: "IX_LeaveCalculationSnapshots_LeaveTypePolicyVersionId",
                table: "LeaveCalculationSnapshots");

            migrationBuilder.DropColumn(
                name: "LeaveTypePolicyVersionId",
                table: "LeaveCalculationSnapshots");
        }
    }
}
