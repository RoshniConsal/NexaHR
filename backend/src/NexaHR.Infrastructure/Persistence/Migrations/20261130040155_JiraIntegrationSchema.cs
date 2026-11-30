using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexaHR.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class JiraIntegrationSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "JiraConnections",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CloudId = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    SiteUrl = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    ProjectId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ProjectKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    ConfigurationVersion = table.Column<long>(type: "bigint", nullable: false),
                    LastSuccessfulSyncAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JiraConnections", x => x.Id);
                    table.CheckConstraint("CK_JiraConnections_ConfigurationVersion", "[ConfigurationVersion] >= 1");
                    table.ForeignKey(
                        name: "FK_JiraConnections_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_JiraConnections_AspNetUsers_UpdatedByUserId",
                        column: x => x.UpdatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "JiraEmployeeMappings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    JiraConnectionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EmployeeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    JiraAccountId = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    VerificationMethod = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    VerifiedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    VerifiedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    MappingVersion = table.Column<long>(type: "bigint", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JiraEmployeeMappings", x => x.Id);
                    table.CheckConstraint("CK_JiraEmployeeMappings_MappingVersion", "[MappingVersion] >= 1");
                    table.CheckConstraint("CK_JiraEmployeeMappings_VerificationMethod", "[VerificationMethod] IN ('AuthorizedLookup','ExternalVerification')");
                    table.ForeignKey(
                        name: "FK_JiraEmployeeMappings_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_JiraEmployeeMappings_AspNetUsers_UpdatedByUserId",
                        column: x => x.UpdatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_JiraEmployeeMappings_AspNetUsers_VerifiedByUserId",
                        column: x => x.VerifiedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_JiraEmployeeMappings_Employees_EmployeeId",
                        column: x => x.EmployeeId,
                        principalTable: "Employees",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_JiraEmployeeMappings_JiraConnections_JiraConnectionId",
                        column: x => x.JiraConnectionId,
                        principalTable: "JiraConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "JiraSyncRuns",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    JiraConnectionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ConfigurationVersion = table.Column<long>(type: "bigint", nullable: false),
                    JiraEmployeeMappingId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    MappingVersion = table.Column<long>(type: "bigint", nullable: true),
                    RequestedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RequestedByRole = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Scope = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RequestedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    StartedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CompletedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    PagesFetched = table.Column<int>(type: "int", nullable: false),
                    IssuesFetched = table.Column<int>(type: "int", nullable: false),
                    ErrorCode = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JiraSyncRuns", x => x.Id);
                    table.CheckConstraint("CK_JiraSyncRuns_ConfigurationVersion", "[ConfigurationVersion] >= 1");
                    table.CheckConstraint("CK_JiraSyncRuns_IssuesFetched", "[IssuesFetched] >= 0 AND [IssuesFetched] <= 2000");
                    table.CheckConstraint("CK_JiraSyncRuns_PagesFetched", "[PagesFetched] >= 0 AND [PagesFetched] <= 20");
                    table.CheckConstraint("CK_JiraSyncRuns_Scope", "([Scope] = 'Project' AND [JiraEmployeeMappingId] IS NULL AND [MappingVersion] IS NULL) OR ([Scope] = 'Employee' AND [JiraEmployeeMappingId] IS NOT NULL AND [MappingVersion] IS NOT NULL AND [MappingVersion] >= 1)");
                    table.CheckConstraint("CK_JiraSyncRuns_Status", "[Status] IN ('Pending','Running','Succeeded','Failed','Superseded')");
                    table.ForeignKey(
                        name: "FK_JiraSyncRuns_AspNetUsers_RequestedByUserId",
                        column: x => x.RequestedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_JiraSyncRuns_JiraConnections_JiraConnectionId",
                        column: x => x.JiraConnectionId,
                        principalTable: "JiraConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_JiraSyncRuns_JiraEmployeeMappings_JiraEmployeeMappingId",
                        column: x => x.JiraEmployeeMappingId,
                        principalTable: "JiraEmployeeMappings",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "JiraCachedIssues",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    JiraConnectionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ConfigurationVersion = table.Column<long>(type: "bigint", nullable: false),
                    JiraSyncRunId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    JiraIssueId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    IssueKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Summary = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Priority = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    ProjectId = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ProjectKey = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    AssigneeAccountId = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    DueDate = table.Column<DateOnly>(type: "date", nullable: true),
                    CachedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JiraCachedIssues", x => x.Id);
                    table.CheckConstraint("CK_JiraCachedIssues_ConfigurationVersion", "[ConfigurationVersion] >= 1");
                    table.ForeignKey(
                        name: "FK_JiraCachedIssues_JiraConnections_JiraConnectionId",
                        column: x => x.JiraConnectionId,
                        principalTable: "JiraConnections",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_JiraCachedIssues_JiraSyncRuns_JiraSyncRunId",
                        column: x => x.JiraSyncRunId,
                        principalTable: "JiraSyncRuns",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_JiraCachedIssues_JiraConnectionId_ConfigurationVersion_AssigneeAccountId",
                table: "JiraCachedIssues",
                columns: new[] { "JiraConnectionId", "ConfigurationVersion", "AssigneeAccountId" });

            migrationBuilder.CreateIndex(
                name: "IX_JiraCachedIssues_JiraSyncRunId_IssueKey",
                table: "JiraCachedIssues",
                columns: new[] { "JiraSyncRunId", "IssueKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_JiraCachedIssues_JiraSyncRunId_JiraIssueId",
                table: "JiraCachedIssues",
                columns: new[] { "JiraSyncRunId", "JiraIssueId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_JiraConnections_CreatedByUserId",
                table: "JiraConnections",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_JiraConnections_IsActive",
                table: "JiraConnections",
                column: "IsActive",
                unique: true,
                filter: "[IsActive] = 1");

            migrationBuilder.CreateIndex(
                name: "IX_JiraConnections_UpdatedByUserId",
                table: "JiraConnections",
                column: "UpdatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_JiraEmployeeMappings_CreatedByUserId",
                table: "JiraEmployeeMappings",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_JiraEmployeeMappings_EmployeeId",
                table: "JiraEmployeeMappings",
                column: "EmployeeId");

            migrationBuilder.CreateIndex(
                name: "IX_JiraEmployeeMappings_JiraConnectionId_EmployeeId",
                table: "JiraEmployeeMappings",
                columns: new[] { "JiraConnectionId", "EmployeeId" },
                unique: true,
                filter: "[IsActive] = 1");

            migrationBuilder.CreateIndex(
                name: "IX_JiraEmployeeMappings_JiraConnectionId_JiraAccountId",
                table: "JiraEmployeeMappings",
                columns: new[] { "JiraConnectionId", "JiraAccountId" },
                unique: true,
                filter: "[IsActive] = 1");

            migrationBuilder.CreateIndex(
                name: "IX_JiraEmployeeMappings_UpdatedByUserId",
                table: "JiraEmployeeMappings",
                column: "UpdatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_JiraEmployeeMappings_VerifiedByUserId",
                table: "JiraEmployeeMappings",
                column: "VerifiedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_JiraSyncRuns_JiraConnectionId_ConfigurationVersion_Status",
                table: "JiraSyncRuns",
                columns: new[] { "JiraConnectionId", "ConfigurationVersion", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_JiraSyncRuns_JiraEmployeeMappingId_MappingVersion_Status",
                table: "JiraSyncRuns",
                columns: new[] { "JiraEmployeeMappingId", "MappingVersion", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_JiraSyncRuns_RequestedByUserId",
                table: "JiraSyncRuns",
                column: "RequestedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_JiraSyncRuns_Status_RequestedAtUtc",
                table: "JiraSyncRuns",
                columns: new[] { "Status", "RequestedAtUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "JiraCachedIssues");

            migrationBuilder.DropTable(
                name: "JiraSyncRuns");

            migrationBuilder.DropTable(
                name: "JiraEmployeeMappings");

            migrationBuilder.DropTable(
                name: "JiraConnections");
        }
    }
}
