using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NexaHR.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class LeaveAttendanceSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AttendanceSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EmployeeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BusinessDate = table.Column<DateOnly>(type: "date", nullable: false),
                    ClockInAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    ClockOutAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Location = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CalendarPolicyVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    IsWorkingDay = table.Column<bool>(type: "bit", nullable: false),
                    IsLate = table.Column<bool>(type: "bit", nullable: false),
                    IsAttendanceOnApprovedLeave = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AttendanceSessions", x => x.Id);
                    table.CheckConstraint("CK_AttendanceSessions_ClockOrder", "[ClockOutAtUtc] IS NULL OR [ClockOutAtUtc] > [ClockInAtUtc]");
                    table.CheckConstraint("CK_AttendanceSessions_LateWorkingDay", "[IsLate] = 0 OR [IsWorkingDay] = 1");
                    table.CheckConstraint("CK_AttendanceSessions_Location", "LEN(LTRIM(RTRIM([Location]))) > 0");
                    table.ForeignKey(
                        name: "FK_AttendanceSessions_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceSessions_AspNetUsers_UpdatedByUserId",
                        column: x => x.UpdatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceSessions_CalendarPolicyVersions_CalendarPolicyVersionId",
                        column: x => x.CalendarPolicyVersionId,
                        principalTable: "CalendarPolicyVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceSessions_Employees_EmployeeId",
                        column: x => x.EmployeeId,
                        principalTable: "Employees",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "LeaveTypes",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    NormalizedName = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    IsPaid = table.Column<bool>(type: "bit", nullable: false),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LeaveTypes", x => x.Id);
                    table.CheckConstraint("CK_LeaveTypes_Name", "LEN(LTRIM(RTRIM([Name]))) > 0");
                    table.CheckConstraint("CK_LeaveTypes_NormalizedName", "LEN(LTRIM(RTRIM([NormalizedName]))) > 0");
                    table.ForeignKey(
                        name: "FK_LeaveTypes_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveTypes_AspNetUsers_UpdatedByUserId",
                        column: x => x.UpdatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AttendanceCorrectionRequests",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EmployeeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AttendanceSessionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    BusinessDate = table.Column<DateOnly>(type: "date", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RequesterRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RequiredApproverRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    OriginalRecordExists = table.Column<bool>(type: "bit", nullable: false),
                    OriginalAttendanceRowVersion = table.Column<byte[]>(type: "varbinary(8)", maxLength: 8, nullable: true),
                    RequiresRevalidation = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AttendanceCorrectionRequests", x => x.Id);
                    table.CheckConstraint("CK_AttendanceCorrectionRequests_OriginalRecord", "([OriginalRecordExists] = 1 AND [AttendanceSessionId] IS NOT NULL AND [OriginalAttendanceRowVersion] IS NOT NULL AND DATALENGTH([OriginalAttendanceRowVersion]) = 8) OR ([OriginalRecordExists] = 0 AND [AttendanceSessionId] IS NULL AND [OriginalAttendanceRowVersion] IS NULL)");
                    table.CheckConstraint("CK_AttendanceCorrectionRequests_Reason", "LEN(LTRIM(RTRIM([Reason]))) > 0");
                    table.CheckConstraint("CK_AttendanceCorrectionRequests_Routing", "([RequesterRole] = 'Employee' AND [RequiredApproverRole] = 'HRManager') OR ([RequesterRole] = 'HRManager' AND [RequiredApproverRole] = 'CEO')");
                    table.CheckConstraint("CK_AttendanceCorrectionRequests_Status", "[Status] IN ('Pending','Approved','Rejected')");
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionRequests_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionRequests_AspNetUsers_UpdatedByUserId",
                        column: x => x.UpdatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionRequests_AttendanceSessions_AttendanceSessionId",
                        column: x => x.AttendanceSessionId,
                        principalTable: "AttendanceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionRequests_Employees_EmployeeId",
                        column: x => x.EmployeeId,
                        principalTable: "Employees",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "LeaveEntitlements",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EmployeeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveYear = table.Column<int>(type: "int", nullable: false),
                    OpeningAllowanceDays = table.Column<int>(type: "int", nullable: false),
                    RemainingDays = table.Column<int>(type: "int", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LeaveEntitlements", x => x.Id);
                    table.CheckConstraint("CK_LeaveEntitlements_LeaveYear", "[LeaveYear] BETWEEN 1 AND 9999");
                    table.CheckConstraint("CK_LeaveEntitlements_OpeningAllowance", "[OpeningAllowanceDays] >= 0");
                    table.CheckConstraint("CK_LeaveEntitlements_RemainingDays", "[RemainingDays] >= 0");
                    table.ForeignKey(
                        name: "FK_LeaveEntitlements_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveEntitlements_AspNetUsers_UpdatedByUserId",
                        column: x => x.UpdatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveEntitlements_Employees_EmployeeId",
                        column: x => x.EmployeeId,
                        principalTable: "Employees",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveEntitlements_LeaveTypes_LeaveTypeId",
                        column: x => x.LeaveTypeId,
                        principalTable: "LeaveTypes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AttendanceCorrectionSnapshots",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AttendanceCorrectionRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SnapshotKind = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RecordExists = table.Column<bool>(type: "bit", nullable: false),
                    BusinessDate = table.Column<DateOnly>(type: "date", nullable: false),
                    ClockInAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    ClockOutAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Location = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    CalendarPolicyVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    IsWorkingDay = table.Column<bool>(type: "bit", nullable: true),
                    IsLate = table.Column<bool>(type: "bit", nullable: true),
                    IsAttendanceOnApprovedLeave = table.Column<bool>(type: "bit", nullable: true),
                    AttendanceRowVersionSnapshot = table.Column<byte[]>(type: "varbinary(8)", maxLength: 8, nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AttendanceCorrectionSnapshots", x => x.Id);
                    table.UniqueConstraint("AK_AttendanceCorrectionSnapshots_AttendanceCorrectionRequestId_Id", x => new { x.AttendanceCorrectionRequestId, x.Id });
                    table.CheckConstraint("CK_AttendanceCorrectionSnapshots_ClockOrder", "[ClockOutAtUtc] IS NULL OR ([ClockInAtUtc] IS NOT NULL AND [ClockOutAtUtc] > [ClockInAtUtc])");
                    table.CheckConstraint("CK_AttendanceCorrectionSnapshots_Kind", "[SnapshotKind] IN ('Original','Proposed','Applied')");
                    table.CheckConstraint("CK_AttendanceCorrectionSnapshots_Late", "[IsLate] IS NULL OR [IsLate] = 0 OR [IsWorkingDay] = 1");
                    table.CheckConstraint("CK_AttendanceCorrectionSnapshots_Record", "([RecordExists] = 1 AND [ClockInAtUtc] IS NOT NULL AND [Location] IS NOT NULL AND LEN(LTRIM(RTRIM([Location]))) > 0 AND [CalendarPolicyVersionId] IS NOT NULL AND [IsWorkingDay] IS NOT NULL AND [IsLate] IS NOT NULL AND [IsAttendanceOnApprovedLeave] IS NOT NULL) OR ([RecordExists] = 0 AND [ClockInAtUtc] IS NULL AND [ClockOutAtUtc] IS NULL AND [Location] IS NULL AND [CalendarPolicyVersionId] IS NULL AND [IsWorkingDay] IS NULL AND [IsLate] IS NULL AND [IsAttendanceOnApprovedLeave] IS NULL AND [AttendanceRowVersionSnapshot] IS NULL)");
                    table.CheckConstraint("CK_AttendanceCorrectionSnapshots_Version", "[AttendanceRowVersionSnapshot] IS NULL OR DATALENGTH([AttendanceRowVersionSnapshot]) = 8");
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionSnapshots_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionSnapshots_AttendanceCorrectionRequests_AttendanceCorrectionRequestId",
                        column: x => x.AttendanceCorrectionRequestId,
                        principalTable: "AttendanceCorrectionRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionSnapshots_CalendarPolicyVersions_CalendarPolicyVersionId",
                        column: x => x.CalendarPolicyVersionId,
                        principalTable: "CalendarPolicyVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "LeaveRequests",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EmployeeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveTypeId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveEntitlementId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LeaveYear = table.Column<int>(type: "int", nullable: false),
                    StartDate = table.Column<DateOnly>(type: "date", nullable: false),
                    EndDate = table.Column<DateOnly>(type: "date", nullable: false),
                    RequestedDays = table.Column<int>(type: "int", nullable: false),
                    IsPaidSnapshot = table.Column<bool>(type: "bit", nullable: false),
                    LeaveTypeNameSnapshot = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RequesterRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RequiredApproverRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RequiresRevalidation = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CancelledAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CancelledByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LeaveRequests", x => x.Id);
                    table.CheckConstraint("CK_LeaveRequests_ApprovalRouting", "([RequesterRole] = 'Employee' AND [RequiredApproverRole] = 'HRManager') OR ([RequesterRole] = 'HRManager' AND [RequiredApproverRole] = 'CEO')");
                    table.CheckConstraint("CK_LeaveRequests_DateRange", "[EndDate] >= [StartDate]");
                    table.CheckConstraint("CK_LeaveRequests_Days", "[RequestedDays] > 0 AND [RequestedDays] <= DATEDIFF(day,[StartDate],[EndDate])+1");
                    table.CheckConstraint("CK_LeaveRequests_LeaveYear", "[LeaveYear] BETWEEN 1 AND 9999 AND YEAR([StartDate]) = [LeaveYear] AND YEAR([EndDate]) = [LeaveYear]");
                    table.CheckConstraint("CK_LeaveRequests_PaidEntitlement", "([IsPaidSnapshot] = 1 AND [LeaveEntitlementId] IS NOT NULL) OR ([IsPaidSnapshot] = 0 AND [LeaveEntitlementId] IS NULL)");
                    table.CheckConstraint("CK_LeaveRequests_Status", "[Status] IN ('Pending','Approved','Rejected','Cancelled')");
                    table.ForeignKey(
                        name: "FK_LeaveRequests_AspNetUsers_CancelledByUserId",
                        column: x => x.CancelledByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveRequests_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveRequests_AspNetUsers_UpdatedByUserId",
                        column: x => x.UpdatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveRequests_Employees_EmployeeId",
                        column: x => x.EmployeeId,
                        principalTable: "Employees",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveRequests_LeaveEntitlements_LeaveEntitlementId",
                        column: x => x.LeaveEntitlementId,
                        principalTable: "LeaveEntitlements",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveRequests_LeaveTypes_LeaveTypeId",
                        column: x => x.LeaveTypeId,
                        principalTable: "LeaveTypes",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AttendanceCorrectionDecisions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AttendanceCorrectionRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Decision = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Comment = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    DecidedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DecidedByRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    DecidedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    OriginalSnapshotId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProposedSnapshotId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AppliedSnapshotId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AppliedAttendanceSessionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RequestRowVersionSnapshot = table.Column<byte[]>(type: "varbinary(8)", maxLength: 8, nullable: false),
                    IdempotencyKey = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AttendanceCorrectionDecisions", x => x.Id);
                    table.CheckConstraint("CK_AttendanceCorrectionDecisions_Applied", "([Decision] = 'Approved' AND [AppliedSnapshotId] IS NOT NULL AND [AppliedAttendanceSessionId] IS NOT NULL) OR ([Decision] = 'Rejected' AND [AppliedSnapshotId] IS NULL AND [AppliedAttendanceSessionId] IS NULL)");
                    table.CheckConstraint("CK_AttendanceCorrectionDecisions_Comment", "[Decision] <> 'Rejected' OR ([Comment] IS NOT NULL AND LEN(LTRIM(RTRIM([Comment]))) > 0)");
                    table.CheckConstraint("CK_AttendanceCorrectionDecisions_Decision", "[Decision] IN ('Approved','Rejected')");
                    table.CheckConstraint("CK_AttendanceCorrectionDecisions_RequestVersion", "DATALENGTH([RequestRowVersionSnapshot]) = 8");
                    table.CheckConstraint("CK_AttendanceCorrectionDecisions_Role", "[DecidedByRole] IN ('HRManager','CEO')");
                    table.CheckConstraint("CK_AttendanceCorrectionDecisions_Snapshots", "[OriginalSnapshotId] <> [ProposedSnapshotId] AND ([AppliedSnapshotId] IS NULL OR ([AppliedSnapshotId] <> [OriginalSnapshotId] AND [AppliedSnapshotId] <> [ProposedSnapshotId]))");
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionDecisions_AspNetUsers_DecidedByUserId",
                        column: x => x.DecidedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionDecisions_AttendanceCorrectionRequests_AttendanceCorrectionRequestId",
                        column: x => x.AttendanceCorrectionRequestId,
                        principalTable: "AttendanceCorrectionRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionDecisions_AttendanceCorrectionSnapshots_AttendanceCorrectionRequestId_AppliedSnapshotId",
                        columns: x => new { x.AttendanceCorrectionRequestId, x.AppliedSnapshotId },
                        principalTable: "AttendanceCorrectionSnapshots",
                        principalColumns: new[] { "AttendanceCorrectionRequestId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionDecisions_AttendanceCorrectionSnapshots_AttendanceCorrectionRequestId_OriginalSnapshotId",
                        columns: x => new { x.AttendanceCorrectionRequestId, x.OriginalSnapshotId },
                        principalTable: "AttendanceCorrectionSnapshots",
                        principalColumns: new[] { "AttendanceCorrectionRequestId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionDecisions_AttendanceCorrectionSnapshots_AttendanceCorrectionRequestId_ProposedSnapshotId",
                        columns: x => new { x.AttendanceCorrectionRequestId, x.ProposedSnapshotId },
                        principalTable: "AttendanceCorrectionSnapshots",
                        principalColumns: new[] { "AttendanceCorrectionRequestId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AttendanceCorrectionDecisions_AttendanceSessions_AppliedAttendanceSessionId",
                        column: x => x.AppliedAttendanceSessionId,
                        principalTable: "AttendanceSessions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "LeaveCalculationSnapshots",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RevisionNumber = table.Column<int>(type: "int", nullable: false),
                    StartDate = table.Column<DateOnly>(type: "date", nullable: false),
                    EndDate = table.Column<DateOnly>(type: "date", nullable: false),
                    CalculatedDays = table.Column<int>(type: "int", nullable: false),
                    CalendarPolicyVersionId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CalculationDetailsJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LeaveCalculationSnapshots", x => x.Id);
                    table.UniqueConstraint("AK_LeaveCalculationSnapshots_LeaveRequestId_Id", x => new { x.LeaveRequestId, x.Id });
                    table.CheckConstraint("CK_LeaveCalculationSnapshots_Dates", "[EndDate] >= [StartDate] AND YEAR([StartDate]) = YEAR([EndDate])");
                    table.CheckConstraint("CK_LeaveCalculationSnapshots_Days", "[CalculatedDays] >= 0 AND [CalculatedDays] <= DATEDIFF(day,[StartDate],[EndDate])+1");
                    table.CheckConstraint("CK_LeaveCalculationSnapshots_Json", "ISJSON([CalculationDetailsJson]) = 1");
                    table.CheckConstraint("CK_LeaveCalculationSnapshots_Revision", "[RevisionNumber] > 0");
                    table.ForeignKey(
                        name: "FK_LeaveCalculationSnapshots_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveCalculationSnapshots_CalendarPolicyVersions_CalendarPolicyVersionId",
                        column: x => x.CalendarPolicyVersionId,
                        principalTable: "CalendarPolicyVersions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveCalculationSnapshots_LeaveRequests_LeaveRequestId",
                        column: x => x.LeaveRequestId,
                        principalTable: "LeaveRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "LeaveCancellationRequests",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RequesterRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RequiredApproverRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    LeaveRequestRowVersionSnapshot = table.Column<byte[]>(type: "varbinary(8)", maxLength: 8, nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    UpdatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    RowVersion = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LeaveCancellationRequests", x => x.Id);
                    table.CheckConstraint("CK_LeaveCancellationRequests_LeaveVersion", "DATALENGTH([LeaveRequestRowVersionSnapshot]) = 8");
                    table.CheckConstraint("CK_LeaveCancellationRequests_Reason", "LEN(LTRIM(RTRIM([Reason]))) > 0");
                    table.CheckConstraint("CK_LeaveCancellationRequests_Routing", "([RequesterRole] = 'Employee' AND [RequiredApproverRole] = 'HRManager') OR ([RequesterRole] = 'HRManager' AND [RequiredApproverRole] = 'CEO')");
                    table.CheckConstraint("CK_LeaveCancellationRequests_Status", "[Status] IN ('Pending','Approved','Rejected')");
                    table.ForeignKey(
                        name: "FK_LeaveCancellationRequests_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveCancellationRequests_AspNetUsers_UpdatedByUserId",
                        column: x => x.UpdatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveCancellationRequests_LeaveRequests_LeaveRequestId",
                        column: x => x.LeaveRequestId,
                        principalTable: "LeaveRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "LeaveDecisions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveCalculationSnapshotId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Decision = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Comment = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    DecidedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DecidedByRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    DecidedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    PreviousBalanceDays = table.Column<int>(type: "int", nullable: true),
                    ResultingBalanceDays = table.Column<int>(type: "int", nullable: true),
                    RequestRowVersionSnapshot = table.Column<byte[]>(type: "varbinary(8)", maxLength: 8, nullable: false),
                    IdempotencyKey = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LeaveDecisions", x => x.Id);
                    table.CheckConstraint("CK_LeaveDecisions_ApproverRole", "[DecidedByRole] IN ('HRManager','CEO')");
                    table.CheckConstraint("CK_LeaveDecisions_Balance", "([PreviousBalanceDays] IS NULL AND [ResultingBalanceDays] IS NULL) OR ([PreviousBalanceDays] IS NOT NULL AND [ResultingBalanceDays] IS NOT NULL AND [PreviousBalanceDays] >= 0 AND [ResultingBalanceDays] >= 0 AND (([Decision] = 'Rejected' AND [ResultingBalanceDays] = [PreviousBalanceDays]) OR ([Decision] = 'Approved' AND [ResultingBalanceDays] < [PreviousBalanceDays])))");
                    table.CheckConstraint("CK_LeaveDecisions_Decision", "[Decision] IN ('Approved','Rejected')");
                    table.CheckConstraint("CK_LeaveDecisions_RejectionComment", "[Decision] <> 'Rejected' OR ([Comment] IS NOT NULL AND LEN(LTRIM(RTRIM([Comment]))) > 0)");
                    table.CheckConstraint("CK_LeaveDecisions_RequestVersion", "DATALENGTH([RequestRowVersionSnapshot]) = 8");
                    table.ForeignKey(
                        name: "FK_LeaveDecisions_AspNetUsers_DecidedByUserId",
                        column: x => x.DecidedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveDecisions_LeaveCalculationSnapshots_LeaveRequestId_LeaveCalculationSnapshotId",
                        columns: x => new { x.LeaveRequestId, x.LeaveCalculationSnapshotId },
                        principalTable: "LeaveCalculationSnapshots",
                        principalColumns: new[] { "LeaveRequestId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveDecisions_LeaveRequests_LeaveRequestId",
                        column: x => x.LeaveRequestId,
                        principalTable: "LeaveRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "LeaveCancellationDecisions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveCancellationRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Decision = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    Comment = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    DecidedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    DecidedByRole = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    DecidedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    PreviousBalanceDays = table.Column<int>(type: "int", nullable: true),
                    ResultingBalanceDays = table.Column<int>(type: "int", nullable: true),
                    RestoredDays = table.Column<int>(type: "int", nullable: false),
                    CancellationRowVersionSnapshot = table.Column<byte[]>(type: "varbinary(8)", maxLength: 8, nullable: false),
                    IdempotencyKey = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LeaveCancellationDecisions", x => x.Id);
                    table.CheckConstraint("CK_LeaveCancellationDecisions_Balance", "([PreviousBalanceDays] IS NULL AND [ResultingBalanceDays] IS NULL AND [RestoredDays] = 0) OR ([PreviousBalanceDays] IS NOT NULL AND [ResultingBalanceDays] IS NOT NULL AND [PreviousBalanceDays] >= 0 AND [ResultingBalanceDays] >= 0 AND CAST([ResultingBalanceDays] AS bigint) = CAST([PreviousBalanceDays] AS bigint) + [RestoredDays])");
                    table.CheckConstraint("CK_LeaveCancellationDecisions_Comment", "[Decision] <> 'Rejected' OR ([Comment] IS NOT NULL AND LEN(LTRIM(RTRIM([Comment]))) > 0)");
                    table.CheckConstraint("CK_LeaveCancellationDecisions_Decision", "[Decision] IN ('Approved','Rejected')");
                    table.CheckConstraint("CK_LeaveCancellationDecisions_RequestVersion", "DATALENGTH([CancellationRowVersionSnapshot]) = 8");
                    table.CheckConstraint("CK_LeaveCancellationDecisions_RestoredDays", "[RestoredDays] >= 0 AND ([Decision] <> 'Rejected' OR [RestoredDays] = 0)");
                    table.CheckConstraint("CK_LeaveCancellationDecisions_Role", "[DecidedByRole] IN ('HRManager','CEO')");
                    table.ForeignKey(
                        name: "FK_LeaveCancellationDecisions_AspNetUsers_DecidedByUserId",
                        column: x => x.DecidedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveCancellationDecisions_LeaveCancellationRequests_LeaveCancellationRequestId",
                        column: x => x.LeaveCancellationRequestId,
                        principalTable: "LeaveCancellationRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "LeaveBalanceLedger",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveEntitlementId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    LeaveRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LeaveDecisionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LeaveCancellationDecisionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    EntryType = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    DaysDelta = table.Column<int>(type: "int", nullable: false),
                    BalanceBeforeDays = table.Column<int>(type: "int", nullable: false),
                    BalanceAfterDays = table.Column<int>(type: "int", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false),
                    CreatedByUserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    IdempotencyKey = table.Column<string>(type: "nvarchar(128)", maxLength: 128, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_LeaveBalanceLedger", x => x.Id);
                    table.CheckConstraint("CK_LeaveBalanceLedger_Balance", "[BalanceBeforeDays] >= 0 AND [BalanceAfterDays] >= 0 AND CAST([BalanceAfterDays] AS bigint) = CAST([BalanceBeforeDays] AS bigint) + [DaysDelta]");
                    table.CheckConstraint("CK_LeaveBalanceLedger_Entry", "([EntryType] = 'Opening' AND [DaysDelta] >= 0 AND [BalanceBeforeDays] = 0 AND [LeaveRequestId] IS NULL AND [LeaveDecisionId] IS NULL AND [LeaveCancellationDecisionId] IS NULL) OR ([EntryType] = 'Adjustment' AND [DaysDelta] <> 0 AND [LeaveRequestId] IS NULL AND [LeaveDecisionId] IS NULL AND [LeaveCancellationDecisionId] IS NULL) OR ([EntryType] = 'ApprovalDebit' AND [DaysDelta] < 0 AND [LeaveRequestId] IS NOT NULL AND [LeaveDecisionId] IS NOT NULL AND [LeaveCancellationDecisionId] IS NULL) OR ([EntryType] = 'CancellationCredit' AND [DaysDelta] > 0 AND [LeaveRequestId] IS NOT NULL AND [LeaveDecisionId] IS NULL AND [LeaveCancellationDecisionId] IS NOT NULL)");
                    table.CheckConstraint("CK_LeaveBalanceLedger_Reason", "LEN(LTRIM(RTRIM([Reason]))) > 0");
                    table.ForeignKey(
                        name: "FK_LeaveBalanceLedger_AspNetUsers_CreatedByUserId",
                        column: x => x.CreatedByUserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveBalanceLedger_LeaveCancellationDecisions_LeaveCancellationDecisionId",
                        column: x => x.LeaveCancellationDecisionId,
                        principalTable: "LeaveCancellationDecisions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveBalanceLedger_LeaveDecisions_LeaveDecisionId",
                        column: x => x.LeaveDecisionId,
                        principalTable: "LeaveDecisions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveBalanceLedger_LeaveEntitlements_LeaveEntitlementId",
                        column: x => x.LeaveEntitlementId,
                        principalTable: "LeaveEntitlements",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_LeaveBalanceLedger_LeaveRequests_LeaveRequestId",
                        column: x => x.LeaveRequestId,
                        principalTable: "LeaveRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionDecisions_AppliedAttendanceSessionId",
                table: "AttendanceCorrectionDecisions",
                column: "AppliedAttendanceSessionId");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionDecisions_AttendanceCorrectionRequestId",
                table: "AttendanceCorrectionDecisions",
                column: "AttendanceCorrectionRequestId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionDecisions_AttendanceCorrectionRequestId_AppliedSnapshotId",
                table: "AttendanceCorrectionDecisions",
                columns: new[] { "AttendanceCorrectionRequestId", "AppliedSnapshotId" });

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionDecisions_AttendanceCorrectionRequestId_OriginalSnapshotId",
                table: "AttendanceCorrectionDecisions",
                columns: new[] { "AttendanceCorrectionRequestId", "OriginalSnapshotId" });

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionDecisions_AttendanceCorrectionRequestId_ProposedSnapshotId",
                table: "AttendanceCorrectionDecisions",
                columns: new[] { "AttendanceCorrectionRequestId", "ProposedSnapshotId" });

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionDecisions_DecidedByUserId",
                table: "AttendanceCorrectionDecisions",
                column: "DecidedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionRequests_AttendanceSessionId",
                table: "AttendanceCorrectionRequests",
                column: "AttendanceSessionId");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionRequests_CreatedByUserId",
                table: "AttendanceCorrectionRequests",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionRequests_EmployeeId_BusinessDate",
                table: "AttendanceCorrectionRequests",
                columns: new[] { "EmployeeId", "BusinessDate" },
                unique: true,
                filter: "[Status] = 'Pending'");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionRequests_RequiredApproverRole_Status_CreatedAtUtc",
                table: "AttendanceCorrectionRequests",
                columns: new[] { "RequiredApproverRole", "Status", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionRequests_Status_BusinessDate",
                table: "AttendanceCorrectionRequests",
                columns: new[] { "Status", "BusinessDate" });

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionRequests_UpdatedByUserId",
                table: "AttendanceCorrectionRequests",
                column: "UpdatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionSnapshots_AttendanceCorrectionRequestId_SnapshotKind",
                table: "AttendanceCorrectionSnapshots",
                columns: new[] { "AttendanceCorrectionRequestId", "SnapshotKind" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionSnapshots_CalendarPolicyVersionId",
                table: "AttendanceCorrectionSnapshots",
                column: "CalendarPolicyVersionId");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceCorrectionSnapshots_CreatedByUserId",
                table: "AttendanceCorrectionSnapshots",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceSessions_BusinessDate",
                table: "AttendanceSessions",
                column: "BusinessDate");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceSessions_CalendarPolicyVersionId",
                table: "AttendanceSessions",
                column: "CalendarPolicyVersionId");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceSessions_CreatedByUserId",
                table: "AttendanceSessions",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceSessions_EmployeeId_BusinessDate",
                table: "AttendanceSessions",
                columns: new[] { "EmployeeId", "BusinessDate" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AttendanceSessions_UpdatedByUserId",
                table: "AttendanceSessions",
                column: "UpdatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveBalanceLedger_CreatedByUserId",
                table: "LeaveBalanceLedger",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveBalanceLedger_LeaveCancellationDecisionId",
                table: "LeaveBalanceLedger",
                column: "LeaveCancellationDecisionId",
                unique: true,
                filter: "[LeaveCancellationDecisionId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveBalanceLedger_LeaveDecisionId",
                table: "LeaveBalanceLedger",
                column: "LeaveDecisionId",
                unique: true,
                filter: "[LeaveDecisionId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveBalanceLedger_LeaveEntitlementId",
                table: "LeaveBalanceLedger",
                column: "LeaveEntitlementId",
                unique: true,
                filter: "[EntryType] = 'Opening'");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveBalanceLedger_LeaveEntitlementId_CreatedAtUtc",
                table: "LeaveBalanceLedger",
                columns: new[] { "LeaveEntitlementId", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_LeaveBalanceLedger_LeaveEntitlementId_IdempotencyKey",
                table: "LeaveBalanceLedger",
                columns: new[] { "LeaveEntitlementId", "IdempotencyKey" },
                unique: true,
                filter: "[IdempotencyKey] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveBalanceLedger_LeaveRequestId_EntryType",
                table: "LeaveBalanceLedger",
                columns: new[] { "LeaveRequestId", "EntryType" },
                unique: true,
                filter: "[LeaveRequestId] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveCalculationSnapshots_CalendarPolicyVersionId",
                table: "LeaveCalculationSnapshots",
                column: "CalendarPolicyVersionId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveCalculationSnapshots_CreatedByUserId",
                table: "LeaveCalculationSnapshots",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveCalculationSnapshots_LeaveRequestId_RevisionNumber",
                table: "LeaveCalculationSnapshots",
                columns: new[] { "LeaveRequestId", "RevisionNumber" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_LeaveCancellationDecisions_DecidedByUserId",
                table: "LeaveCancellationDecisions",
                column: "DecidedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveCancellationDecisions_LeaveCancellationRequestId",
                table: "LeaveCancellationDecisions",
                column: "LeaveCancellationRequestId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_LeaveCancellationRequests_CreatedByUserId",
                table: "LeaveCancellationRequests",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveCancellationRequests_LeaveRequestId",
                table: "LeaveCancellationRequests",
                column: "LeaveRequestId",
                unique: true,
                filter: "[Status] IN ('Pending','Approved')");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveCancellationRequests_RequiredApproverRole_Status_CreatedAtUtc",
                table: "LeaveCancellationRequests",
                columns: new[] { "RequiredApproverRole", "Status", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_LeaveCancellationRequests_UpdatedByUserId",
                table: "LeaveCancellationRequests",
                column: "UpdatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveDecisions_DecidedByUserId",
                table: "LeaveDecisions",
                column: "DecidedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveDecisions_LeaveRequestId",
                table: "LeaveDecisions",
                column: "LeaveRequestId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_LeaveDecisions_LeaveRequestId_LeaveCalculationSnapshotId",
                table: "LeaveDecisions",
                columns: new[] { "LeaveRequestId", "LeaveCalculationSnapshotId" });

            migrationBuilder.CreateIndex(
                name: "IX_LeaveEntitlements_CreatedByUserId",
                table: "LeaveEntitlements",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveEntitlements_EmployeeId_LeaveTypeId_LeaveYear",
                table: "LeaveEntitlements",
                columns: new[] { "EmployeeId", "LeaveTypeId", "LeaveYear" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_LeaveEntitlements_LeaveTypeId",
                table: "LeaveEntitlements",
                column: "LeaveTypeId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveEntitlements_LeaveYear_LeaveTypeId",
                table: "LeaveEntitlements",
                columns: new[] { "LeaveYear", "LeaveTypeId" });

            migrationBuilder.CreateIndex(
                name: "IX_LeaveEntitlements_UpdatedByUserId",
                table: "LeaveEntitlements",
                column: "UpdatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveRequests_CancelledByUserId",
                table: "LeaveRequests",
                column: "CancelledByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveRequests_CreatedByUserId",
                table: "LeaveRequests",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveRequests_EmployeeId_Status_StartDate_EndDate",
                table: "LeaveRequests",
                columns: new[] { "EmployeeId", "Status", "StartDate", "EndDate" });

            migrationBuilder.CreateIndex(
                name: "IX_LeaveRequests_LeaveEntitlementId",
                table: "LeaveRequests",
                column: "LeaveEntitlementId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveRequests_LeaveTypeId",
                table: "LeaveRequests",
                column: "LeaveTypeId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveRequests_RequiredApproverRole_Status_CreatedAtUtc",
                table: "LeaveRequests",
                columns: new[] { "RequiredApproverRole", "Status", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_LeaveRequests_UpdatedByUserId",
                table: "LeaveRequests",
                column: "UpdatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveTypes_CreatedByUserId",
                table: "LeaveTypes",
                column: "CreatedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveTypes_IsActive",
                table: "LeaveTypes",
                column: "IsActive");

            migrationBuilder.CreateIndex(
                name: "IX_LeaveTypes_NormalizedName",
                table: "LeaveTypes",
                column: "NormalizedName",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_LeaveTypes_UpdatedByUserId",
                table: "LeaveTypes",
                column: "UpdatedByUserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AttendanceCorrectionDecisions");

            migrationBuilder.DropTable(
                name: "LeaveBalanceLedger");

            migrationBuilder.DropTable(
                name: "AttendanceCorrectionSnapshots");

            migrationBuilder.DropTable(
                name: "LeaveCancellationDecisions");

            migrationBuilder.DropTable(
                name: "LeaveDecisions");

            migrationBuilder.DropTable(
                name: "AttendanceCorrectionRequests");

            migrationBuilder.DropTable(
                name: "LeaveCancellationRequests");

            migrationBuilder.DropTable(
                name: "LeaveCalculationSnapshots");

            migrationBuilder.DropTable(
                name: "AttendanceSessions");

            migrationBuilder.DropTable(
                name: "LeaveRequests");

            migrationBuilder.DropTable(
                name: "LeaveEntitlements");

            migrationBuilder.DropTable(
                name: "LeaveTypes");
        }
    }
}
