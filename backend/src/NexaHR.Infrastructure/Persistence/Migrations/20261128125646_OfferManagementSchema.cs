using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexaHR.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class OfferManagementSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "Offers",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ApplicationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CurrentVersion = table.Column<int>(type: "int", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Offers", x => x.Id);
                    table.CheckConstraint("CK_Offers_CurrentVersion", "[CurrentVersion] >= 1");
                    table.ForeignKey(
                        name: "FK_Offers_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_Offers_CandidateApplications_ApplicationId",
                        column: x => x.ApplicationId,
                        principalTable: "CandidateApplications",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OfferVersions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OfferId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    VacancyRevisionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Position = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    EmploymentType = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    ProposedJoiningDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Terms = table.Column<string>(type: "nvarchar(max)", maxLength: 20000, nullable: false),
                    ResponseDeadlineUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    IssuedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    IssuedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    SelectionReason = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    CandidateInterestConfirmation = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    StatusChangedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OfferVersions", x => x.Id);
                    table.CheckConstraint("CK_OfferVersions_Deadline", "[ResponseDeadlineUtc] > [IssuedAtUtc]");
                    table.CheckConstraint("CK_OfferVersions_Status", "[Status] IN ('AwaitingResponse', 'Accepted', 'Declined', 'Expired', 'Withdrawn', 'Superseded', 'ApplicationWithdrawn')");
                    table.CheckConstraint("CK_OfferVersions_StatusTimestamp", "([Status] = 'AwaitingResponse' AND [StatusChangedAtUtc] IS NULL) OR ([Status] <> 'AwaitingResponse' AND [StatusChangedAtUtc] IS NOT NULL AND [StatusChangedAtUtc] >= [IssuedAtUtc])");
                    table.CheckConstraint("CK_OfferVersions_Version", "[Version] >= 1");
                    table.ForeignKey(
                        name: "FK_OfferVersions_AspNetUsers_IssuedByUserId",
                        column: x => x.IssuedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OfferVersions_Offers_OfferId",
                        column: x => x.OfferId,
                        principalTable: "Offers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OfferVersions_VacancyRevisions_VacancyRevisionId",
                        column: x => x.VacancyRevisionId,
                        principalTable: "VacancyRevisions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OfferLifecycleEvents",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OfferVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Sequence = table.Column<int>(type: "int", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    PreviousStatus = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    NewStatus = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    ActorUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ActorRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OfferLifecycleEvents", x => x.Id);
                    table.CheckConstraint("CK_OfferLifecycleEvents_Sequence", "[Sequence] >= 1");
                    table.ForeignKey(
                        name: "FK_OfferLifecycleEvents_AspNetUsers_ActorUserId",
                        column: x => x.ActorUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OfferLifecycleEvents_OfferVersions_OfferVersionId",
                        column: x => x.OfferVersionId,
                        principalTable: "OfferVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OfferResponses",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OfferVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CandidateUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Decision = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    AcknowledgedTerms = table.Column<bool>(type: "bit", nullable: false),
                    AcknowledgedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    RespondedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OfferResponses", x => x.Id);
                    table.CheckConstraint("CK_OfferResponses_Acknowledgement", "[AcknowledgedTerms] = 1");
                    table.CheckConstraint("CK_OfferResponses_Decision", "[Decision] IN ('Accept', 'Decline')");
                    table.CheckConstraint("CK_OfferResponses_Timestamps", "[RespondedAtUtc] >= [AcknowledgedAtUtc]");
                    table.ForeignKey(
                        name: "FK_OfferResponses_AspNetUsers_CandidateUserId",
                        column: x => x.CandidateUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OfferResponses_OfferVersions_OfferVersionId",
                        column: x => x.OfferVersionId,
                        principalTable: "OfferVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_OfferLifecycleEvents_ActorUserId",
                table: "OfferLifecycleEvents",
                column: "ActorUserId");

            migrationBuilder.CreateIndex(
                name: "IX_OfferLifecycleEvents_OfferVersionId_Sequence",
                table: "OfferLifecycleEvents",
                columns: new[] { "OfferVersionId", "Sequence" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OfferResponses_CandidateUserId",
                table: "OfferResponses",
                column: "CandidateUserId");

            migrationBuilder.CreateIndex(
                name: "IX_OfferResponses_OfferVersionId",
                table: "OfferResponses",
                column: "OfferVersionId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Offers_ApplicationId",
                table: "Offers",
                column: "ApplicationId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Offers_CreatedByUserId",
                table: "Offers",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_OfferVersions_IssuedByUserId",
                table: "OfferVersions",
                column: "IssuedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_OfferVersions_OfferId_Version",
                table: "OfferVersions",
                columns: new[] { "OfferId", "Version" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OfferVersions_Status_ResponseDeadlineUtc",
                table: "OfferVersions",
                columns: new[] { "Status", "ResponseDeadlineUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_OfferVersions_VacancyRevisionId",
                table: "OfferVersions",
                column: "VacancyRevisionId");

            migrationBuilder.CreateIndex(
                name: "UX_OfferVersions_ActiveOffer",
                table: "OfferVersions",
                column: "OfferId",
                unique: true,
                filter: "[Status] IN ('AwaitingResponse', 'Accepted')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "OfferLifecycleEvents");

            migrationBuilder.DropTable(
                name: "OfferResponses");

            migrationBuilder.DropTable(
                name: "OfferVersions");

            migrationBuilder.DropTable(
                name: "Offers");
        }
    }
}
