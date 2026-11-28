using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexaHR.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class EmployeeActivationSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ApplicationWorkEmailVerifications",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ApplicationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OfferVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProposedEmail = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    NormalizedProposedEmail = table.Column<string>(type: "nvarchar(256)", maxLength: 256, nullable: false),
                    TokenHash = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    RequestedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ExpiresAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ConfirmedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    RevokedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    ConsumedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ApplicationWorkEmailVerifications", x => x.Id);
                    table.CheckConstraint("CK_ApplicationWorkEmailVerification_Confirmation", "[ConfirmedAtUtc] IS NULL OR ([ConfirmedAtUtc] >= [CreatedAtUtc] AND [ConfirmedAtUtc] < [ExpiresAtUtc])");
                    table.CheckConstraint("CK_ApplicationWorkEmailVerification_Consumption", "[ConsumedAtUtc] IS NULL OR ([ConfirmedAtUtc] IS NOT NULL AND [RevokedAtUtc] IS NULL AND [ConsumedAtUtc] >= [ConfirmedAtUtc])");
                    table.CheckConstraint("CK_ApplicationWorkEmailVerification_Expiry", "[ExpiresAtUtc] > [CreatedAtUtc]");
                    table.CheckConstraint("CK_ApplicationWorkEmailVerification_Revocation", "[RevokedAtUtc] IS NULL OR [RevokedAtUtc] >= [CreatedAtUtc]");
                    table.ForeignKey(
                        name: "FK_ApplicationWorkEmailVerifications_AspNetUsers_RequestedByUserId",
                        column: x => x.RequestedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ApplicationWorkEmailVerifications_CandidateApplications_ApplicationId",
                        column: x => x.ApplicationId,
                        principalTable: "CandidateApplications",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ApplicationWorkEmailVerifications_OfferVersions_OfferVersionId",
                        column: x => x.OfferVersionId,
                        principalTable: "OfferVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "EmployeeActivations",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ApplicationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OfferVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    WorkEmailVerificationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EmployeeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CandidateUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    VacancyId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    VacancyRevisionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AllocatedOpeningNumber = table.Column<int>(type: "int", nullable: false),
                    IdempotencyKeyHash = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    RequestFingerprint = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    ActivatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ActivatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmployeeActivations", x => x.Id);
                    table.CheckConstraint("CK_EmployeeActivation_OpeningNumber", "[AllocatedOpeningNumber] >= 1");
                    table.ForeignKey(
                        name: "FK_EmployeeActivations_ApplicationWorkEmailVerifications_WorkEmailVerificationId",
                        column: x => x.WorkEmailVerificationId,
                        principalTable: "ApplicationWorkEmailVerifications",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_EmployeeActivations_AspNetUsers_ActivatedByUserId",
                        column: x => x.ActivatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_EmployeeActivations_AspNetUsers_CandidateUserId",
                        column: x => x.CandidateUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_EmployeeActivations_CandidateApplications_ApplicationId",
                        column: x => x.ApplicationId,
                        principalTable: "CandidateApplications",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_EmployeeActivations_Employees_EmployeeId",
                        column: x => x.EmployeeId,
                        principalTable: "Employees",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_EmployeeActivations_OfferVersions_OfferVersionId",
                        column: x => x.OfferVersionId,
                        principalTable: "OfferVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_EmployeeActivations_Vacancies_VacancyId",
                        column: x => x.VacancyId,
                        principalTable: "Vacancies",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_EmployeeActivations_VacancyRevisions_VacancyRevisionId",
                        column: x => x.VacancyRevisionId,
                        principalTable: "VacancyRevisions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "OnboardingTasks",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EmployeeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ActivationId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TaskKey = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    TaskVersion = table.Column<int>(type: "int", nullable: false),
                    TaskType = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Title = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    OwnerRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    AssignedUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PolicyVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    PolicyAcknowledgementId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    DueDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CompletedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CompletedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CompletionNote = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OnboardingTasks", x => x.Id);
                    table.CheckConstraint("CK_OnboardingTask_Completion", "([Status] = 'Pending' AND [CompletedByUserId] IS NULL AND [CompletedAtUtc] IS NULL AND [CompletionNote] IS NULL) OR ([Status] = 'Completed' AND [CompletedByUserId] IS NOT NULL AND [CompletedAtUtc] IS NOT NULL AND [CompletedAtUtc] >= [CreatedAtUtc])");
                    table.CheckConstraint("CK_OnboardingTask_OwnerRole", "[OwnerRole] IN ('Employee', 'HRManager')");
                    table.CheckConstraint("CK_OnboardingTask_Ownership", "([TaskType] IN ('ProfileCompletion', 'PolicyAcknowledgement') AND [OwnerRole] = 'Employee' AND [AssignedUserId] IS NOT NULL) OR ([TaskType] IN ('EquipmentProvision', 'TeamInduction', 'ExternalAccountConfirmation') AND [OwnerRole] = 'HRManager')");
                    table.CheckConstraint("CK_OnboardingTask_PolicyEvidence", "([Status] = 'Pending' AND [PolicyAcknowledgementId] IS NULL) OR ([Status] = 'Completed' AND ([TaskType] <> 'PolicyAcknowledgement' OR [PolicyAcknowledgementId] IS NOT NULL))");
                    table.CheckConstraint("CK_OnboardingTask_PolicyVersion", "([TaskType] = 'PolicyAcknowledgement' AND [PolicyVersionId] IS NOT NULL) OR ([TaskType] <> 'PolicyAcknowledgement' AND [PolicyVersionId] IS NULL AND [PolicyAcknowledgementId] IS NULL)");
                    table.CheckConstraint("CK_OnboardingTask_Status", "[Status] IN ('Pending', 'Completed')");
                    table.CheckConstraint("CK_OnboardingTask_Type", "[TaskType] IN ('ProfileCompletion', 'PolicyAcknowledgement', 'EquipmentProvision', 'TeamInduction', 'ExternalAccountConfirmation')");
                    table.CheckConstraint("CK_OnboardingTask_Version", "[TaskVersion] >= 1");
                    table.ForeignKey(
                        name: "FK_OnboardingTasks_AspNetUsers_AssignedUserId",
                        column: x => x.AssignedUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OnboardingTasks_AspNetUsers_CompletedByUserId",
                        column: x => x.CompletedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OnboardingTasks_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OnboardingTasks_EmployeeActivations_ActivationId",
                        column: x => x.ActivationId,
                        principalTable: "EmployeeActivations",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OnboardingTasks_Employees_EmployeeId",
                        column: x => x.EmployeeId,
                        principalTable: "Employees",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OnboardingTasks_HrPolicyVersions_PolicyVersionId",
                        column: x => x.PolicyVersionId,
                        principalTable: "HrPolicyVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_OnboardingTasks_PolicyAcknowledgements_PolicyAcknowledgementId",
                        column: x => x.PolicyAcknowledgementId,
                        principalTable: "PolicyAcknowledgements",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ApplicationWorkEmailVerifications_ApplicationId",
                table: "ApplicationWorkEmailVerifications",
                column: "ApplicationId",
                unique: true,
                filter: "[RevokedAtUtc] IS NULL AND [ConsumedAtUtc] IS NULL");

            migrationBuilder.CreateIndex(
                name: "IX_ApplicationWorkEmailVerifications_NormalizedProposedEmail",
                table: "ApplicationWorkEmailVerifications",
                column: "NormalizedProposedEmail");

            migrationBuilder.CreateIndex(
                name: "IX_ApplicationWorkEmailVerifications_OfferVersionId",
                table: "ApplicationWorkEmailVerifications",
                column: "OfferVersionId");

            migrationBuilder.CreateIndex(
                name: "IX_ApplicationWorkEmailVerifications_RequestedByUserId",
                table: "ApplicationWorkEmailVerifications",
                column: "RequestedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_ApplicationWorkEmailVerifications_TokenHash",
                table: "ApplicationWorkEmailVerifications",
                column: "TokenHash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeActivations_ActivatedByUserId_IdempotencyKeyHash",
                table: "EmployeeActivations",
                columns: new[] { "ActivatedByUserId", "IdempotencyKeyHash" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeActivations_ApplicationId",
                table: "EmployeeActivations",
                column: "ApplicationId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeActivations_CandidateUserId",
                table: "EmployeeActivations",
                column: "CandidateUserId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeActivations_EmployeeId",
                table: "EmployeeActivations",
                column: "EmployeeId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeActivations_OfferVersionId",
                table: "EmployeeActivations",
                column: "OfferVersionId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeActivations_VacancyId_AllocatedOpeningNumber",
                table: "EmployeeActivations",
                columns: new[] { "VacancyId", "AllocatedOpeningNumber" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeActivations_VacancyRevisionId",
                table: "EmployeeActivations",
                column: "VacancyRevisionId");

            migrationBuilder.CreateIndex(
                name: "IX_EmployeeActivations_WorkEmailVerificationId",
                table: "EmployeeActivations",
                column: "WorkEmailVerificationId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OnboardingTasks_ActivationId",
                table: "OnboardingTasks",
                column: "ActivationId");

            migrationBuilder.CreateIndex(
                name: "IX_OnboardingTasks_AssignedUserId",
                table: "OnboardingTasks",
                column: "AssignedUserId");

            migrationBuilder.CreateIndex(
                name: "IX_OnboardingTasks_CompletedByUserId",
                table: "OnboardingTasks",
                column: "CompletedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_OnboardingTasks_CreatedByUserId",
                table: "OnboardingTasks",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_OnboardingTasks_EmployeeId_Status",
                table: "OnboardingTasks",
                columns: new[] { "EmployeeId", "Status" });

            migrationBuilder.CreateIndex(
                name: "IX_OnboardingTasks_EmployeeId_TaskKey_TaskVersion",
                table: "OnboardingTasks",
                columns: new[] { "EmployeeId", "TaskKey", "TaskVersion" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_OnboardingTasks_OwnerRole_Status_DueDate",
                table: "OnboardingTasks",
                columns: new[] { "OwnerRole", "Status", "DueDate" });

            migrationBuilder.CreateIndex(
                name: "IX_OnboardingTasks_PolicyAcknowledgementId",
                table: "OnboardingTasks",
                column: "PolicyAcknowledgementId");

            migrationBuilder.CreateIndex(
                name: "IX_OnboardingTasks_PolicyVersionId",
                table: "OnboardingTasks",
                column: "PolicyVersionId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "OnboardingTasks");

            migrationBuilder.DropTable(
                name: "EmployeeActivations");

            migrationBuilder.DropTable(
                name: "ApplicationWorkEmailVerifications");
        }
    }
}
