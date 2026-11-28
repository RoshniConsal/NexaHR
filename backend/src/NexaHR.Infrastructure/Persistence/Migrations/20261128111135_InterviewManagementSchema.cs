using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexaHR.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class InterviewManagementSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "InterviewRounds",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ApplicationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RoundNumber = table.Column<int>(type: "int", nullable: false),
                    Label = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    StartsAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    EndsAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Mode = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Location = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    Interviewers = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    CurrentFeedbackVersion = table.Column<int>(type: "int", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CompletedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CompletedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CancelledByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CancelledAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InterviewRounds", x => x.Id);
                    table.CheckConstraint("CK_InterviewRounds_FeedbackVersion", "[CurrentFeedbackVersion] >= 0");
                    table.CheckConstraint("CK_InterviewRounds_Mode", "[Mode] IN ('Online','Onsite')");
                    table.CheckConstraint("CK_InterviewRounds_RoundNumber", "[RoundNumber] > 0");
                    table.CheckConstraint("CK_InterviewRounds_Status", "[Status] IN ('Scheduled','Completed','Cancelled')");
                    table.CheckConstraint("CK_InterviewRounds_TimeRange", "[EndsAtUtc] > [StartsAtUtc]");
                    table.ForeignKey(
                        name: "FK_InterviewRounds_AspNetUsers_CancelledByUserId",
                        column: x => x.CancelledByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_InterviewRounds_AspNetUsers_CompletedByUserId",
                        column: x => x.CompletedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_InterviewRounds_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_InterviewRounds_AspNetUsers_UpdatedByUserId",
                        column: x => x.UpdatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_InterviewRounds_CandidateApplications_ApplicationId",
                        column: x => x.ApplicationId,
                        principalTable: "CandidateApplications",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "InterviewFeedbacks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    InterviewRoundId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Version = table.Column<int>(type: "int", nullable: false),
                    Recommendation = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Summary = table.Column<string>(type: "nvarchar(max)", maxLength: 5000, nullable: false),
                    ReviewerUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InterviewFeedbacks", x => x.Id);
                    table.CheckConstraint("CK_InterviewFeedbacks_Recommendation", "[Recommendation] IN ('Proceed','Hold','Reject')");
                    table.CheckConstraint("CK_InterviewFeedbacks_Version", "[Version] > 0");
                    table.ForeignKey(
                        name: "FK_InterviewFeedbacks_AspNetUsers_ReviewerUserId",
                        column: x => x.ReviewerUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_InterviewFeedbacks_InterviewRounds_InterviewRoundId",
                        column: x => x.InterviewRoundId,
                        principalTable: "InterviewRounds",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "InterviewScheduleHistories",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    InterviewRoundId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Sequence = table.Column<int>(type: "int", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    PreviousStartsAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    PreviousEndsAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    PreviousMode = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: true),
                    PreviousLocation = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    NewStartsAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    NewEndsAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    NewMode = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: true),
                    NewLocation = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    Reason = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    ActorUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InterviewScheduleHistories", x => x.Id);
                    table.CheckConstraint("CK_InterviewScheduleHistories_Action", "[Action] IN ('Scheduled','Rescheduled','Cancelled')");
                    table.CheckConstraint("CK_InterviewScheduleHistories_Sequence", "[Sequence] > 0");
                    table.ForeignKey(
                        name: "FK_InterviewScheduleHistories_AspNetUsers_ActorUserId",
                        column: x => x.ActorUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_InterviewScheduleHistories_InterviewRounds_InterviewRoundId",
                        column: x => x.InterviewRoundId,
                        principalTable: "InterviewRounds",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "InterviewRatings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    InterviewFeedbackId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    VacancyCriterionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CriterionLabel = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    Rating = table.Column<int>(type: "int", nullable: false),
                    EvidenceComment = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_InterviewRatings", x => x.Id);
                    table.CheckConstraint("CK_InterviewRatings_Rating", "[Rating] BETWEEN 1 AND 5");
                    table.ForeignKey(
                        name: "FK_InterviewRatings_InterviewFeedbacks_InterviewFeedbackId",
                        column: x => x.InterviewFeedbackId,
                        principalTable: "InterviewFeedbacks",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_InterviewRatings_VacancyCriteria_VacancyCriterionId",
                        column: x => x.VacancyCriterionId,
                        principalTable: "VacancyCriteria",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_InterviewFeedbacks_InterviewRoundId_Version",
                table: "InterviewFeedbacks",
                columns: new[] { "InterviewRoundId", "Version" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_InterviewFeedbacks_ReviewerUserId",
                table: "InterviewFeedbacks",
                column: "ReviewerUserId");

            migrationBuilder.CreateIndex(
                name: "IX_InterviewRatings_InterviewFeedbackId_VacancyCriterionId",
                table: "InterviewRatings",
                columns: new[] { "InterviewFeedbackId", "VacancyCriterionId" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_InterviewRatings_VacancyCriterionId",
                table: "InterviewRatings",
                column: "VacancyCriterionId");

            migrationBuilder.CreateIndex(
                name: "IX_InterviewRounds_ApplicationId_RoundNumber",
                table: "InterviewRounds",
                columns: new[] { "ApplicationId", "RoundNumber" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_InterviewRounds_ApplicationId_Status_StartsAtUtc_EndsAtUtc",
                table: "InterviewRounds",
                columns: new[] { "ApplicationId", "Status", "StartsAtUtc", "EndsAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_InterviewRounds_CancelledByUserId",
                table: "InterviewRounds",
                column: "CancelledByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_InterviewRounds_CompletedByUserId",
                table: "InterviewRounds",
                column: "CompletedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_InterviewRounds_CreatedByUserId",
                table: "InterviewRounds",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_InterviewRounds_Status_StartsAtUtc",
                table: "InterviewRounds",
                columns: new[] { "Status", "StartsAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_InterviewRounds_UpdatedByUserId",
                table: "InterviewRounds",
                column: "UpdatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_InterviewScheduleHistories_ActorUserId",
                table: "InterviewScheduleHistories",
                column: "ActorUserId");

            migrationBuilder.CreateIndex(
                name: "IX_InterviewScheduleHistories_InterviewRoundId_Sequence",
                table: "InterviewScheduleHistories",
                columns: new[] { "InterviewRoundId", "Sequence" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "InterviewRatings");

            migrationBuilder.DropTable(
                name: "InterviewScheduleHistories");

            migrationBuilder.DropTable(
                name: "InterviewFeedbacks");

            migrationBuilder.DropTable(
                name: "InterviewRounds");
        }
    }
}
