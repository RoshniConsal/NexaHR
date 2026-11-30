using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexaHR.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class CalendarPolicySchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CalendarPolicyVersions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    VersionNumber = table.Column<int>(type: "int", nullable: false),
                    EffectiveFrom = table.Column<DateOnly>(type: "date", nullable: false),
                    WorkingDaysMask = table.Column<int>(type: "int", nullable: false),
                    StandardStartTime = table.Column<TimeOnly>(type: "time(0)", nullable: false),
                    GraceMinutes = table.Column<int>(type: "int", nullable: false),
                    BusinessTimeZone = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ChangeReason = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CalendarPolicyVersions", x => x.Id);
                    table.CheckConstraint("CK_CalendarPolicyVersions_GraceMinutes", "[GraceMinutes] BETWEEN 0 AND 1439");
                    table.CheckConstraint("CK_CalendarPolicyVersions_TimeZone", "[BusinessTimeZone] = 'Asia/Colombo'");
                    table.CheckConstraint("CK_CalendarPolicyVersions_VersionNumber", "[VersionNumber] > 0");
                    table.CheckConstraint("CK_CalendarPolicyVersions_WorkingDaysMask", "[WorkingDaysMask] BETWEEN 1 AND 127");
                    table.ForeignKey(
                        name: "FK_CalendarPolicyVersions_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "CalendarHolidays",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    HolidayId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CalendarPolicyVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    HolidayDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CalendarHolidays", x => x.Id);
                    table.ForeignKey(
                        name: "FK_CalendarHolidays_CalendarPolicyVersions_CalendarPolicyVersionId",
                        column: x => x.CalendarPolicyVersionId,
                        principalTable: "CalendarPolicyVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CalendarHolidays_CalendarPolicyVersionId_HolidayDate",
                table: "CalendarHolidays",
                columns: new[] { "CalendarPolicyVersionId", "HolidayDate" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CalendarHolidays_CalendarPolicyVersionId_HolidayId",
                table: "CalendarHolidays",
                columns: new[] { "CalendarPolicyVersionId", "HolidayId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CalendarPolicyVersions_CreatedByUserId",
                table: "CalendarPolicyVersions",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_CalendarPolicyVersions_EffectiveFrom",
                table: "CalendarPolicyVersions",
                column: "EffectiveFrom",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_CalendarPolicyVersions_VersionNumber",
                table: "CalendarPolicyVersions",
                column: "VersionNumber",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CalendarHolidays");

            migrationBuilder.DropTable(
                name: "CalendarPolicyVersions");
        }
    }
}
