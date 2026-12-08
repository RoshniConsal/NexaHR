using System.Text.RegularExpressions;
using NexaHR.Application.DTOs.Audit;
using NexaHR.Application.Interfaces.Audit;
using NexaHR.Domain.Constants;
using NexaHR.Domain.Entities;
using NexaHR.Infrastructure.Persistence;

namespace NexaHR.Infrastructure.Services.Audit;

public sealed class AuditWriter : IAuditWriter
{
    private readonly NexaHRDbContext _db;

    public AuditWriter(NexaHRDbContext db)
    {
        _db = db;
    }

    private static string ValidateCode(
        string value,
        int maxLength,
        string field)
    {
        if (string.IsNullOrWhiteSpace(value))
            throw new ArgumentException(
                $"{field} is required.");

        value = value.Trim();

        if (value.Length > maxLength ||
            !Regex.IsMatch(
                value,
                @"\A[A-Za-z][A-Za-z0-9_.-]*\z"))
        {
            throw new ArgumentException(
                $"Invalid audit code: {field}.");
        }

        return value;
    }

    public Guid StageEvent(AuditWriteRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);

        var role = ValidateCode(
            request.ActorRole, 30, "ActorRole");

        if (role != AppRoles.CEO &&
            role != AppRoles.HRManager &&
            role != AppRoles.Candidate &&
            role != AppRoles.Employee &&
            role != "System")
        {
            throw new ArgumentException(
                "Invalid audit actor role.");
        }

        if (role != "System" &&
            (!request.ActorUserId.HasValue ||
             request.ActorUserId == Guid.Empty))
        {
            throw new ArgumentException(
                "Audit actor identity is required.");
        }

        if (role == "System" &&
            request.ActorUserId.HasValue)
        {
            throw new ArgumentException(
                "Invalid system actor identity.");
        }

        var module = ValidateCode(
            request.Module, 50, "Module");

        var action = ValidateCode(
            request.Action, 100, "Action");

        var entityType = ValidateCode(
            request.EntityType, 50, "EntityType");

        var outcome = ValidateCode(
            request.Outcome, 30, "Outcome");

        if (outcome is not
            ("success" or "failure" or
             "denied" or "pending"))
        {
            throw new ArgumentException(
                "Invalid audit outcome.");
        }

        var reasonCode =
            string.IsNullOrWhiteSpace(request.ReasonCode)
                ? null
                : ValidateCode(
                    request.ReasonCode,
                    100,
                    "ReasonCode");

        var hasEntityId =
            request.EntityId.HasValue &&
            request.EntityId != Guid.Empty;

        var isAllowedEvent =
            outcome == "success" &&
            (
                (module == "Privacy" &&
                 entityType == "ProcessingPolicy" &&
                 action == "ProcessingPolicyRecorded" &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is null)

                ||

                (module == "Privacy" &&
                 entityType == "LegalHold" &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is null &&
                 (
                     action == "LegalHoldPlaced" ||
                     action == "LegalHoldUpdated" ||
                     action == "LegalHoldReleased"
                 ))

                ||

                (module == "Company" &&
                 entityType == "CompanySettings" &&
                 action == "CompanySettingsUpdated" &&
                 role == AppRoles.HRManager &&
                 request.EntityId is null &&
                 reasonCode is null)

                ||

                (module == "Departments" &&
                 entityType == "Department" &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is null &&
                 action is
                    ("DepartmentCreated" or
                     "DepartmentUpdated" or
                     "DepartmentArchived"))

                ||

                (module == "Recruitment" &&
                 entityType == "CandidateApplication" &&
                 action == "ApplicationWithdrawn" &&
                 role == AppRoles.Candidate &&
                 hasEntityId &&
                 reasonCode is null)

                ||

                (module == "Recruitment" &&
                 entityType == "CandidateApplication" &&
                 action == "ApplicationSubmitted" &&
                 role == AppRoles.Candidate &&
                 hasEntityId &&
                 reasonCode is null)

                ||

                (module == "Recruitment" &&
                 entityType == "ApplicationConsent" &&
                 action == "ApplicationAiConsentChanged" &&
                 role == AppRoles.Candidate &&
                 hasEntityId &&
                 reasonCode is null)

                ||

                (module == "Recruitment" &&
                 entityType == "CandidateApplication" &&
                 action == "ApplicationStageChanged" &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is null)

                ||

                (module == "Recruitment" &&
                 entityType == "CvReviewVersion" &&
                 action is ("CvReviewDraftSaved" or "CvReviewConfirmed" or "CvReviewRevalidated") &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is null)

                ||

                (module == "Recruitment" &&
                 entityType == "CvExtractionRun" &&
                 action == "CvExtractionQueued" &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is null)

                ||
            (module == "Recruitment" &&
                 entityType == "CvMatchRun" &&
                 action == "CvMatchCreated" &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is null)

                ||
                (module == "Recruitment" &&
                 entityType == "SkillCatalogueVersion" &&
                 action == "SkillCataloguePublished" &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is null)

                ||

                (module == "Recruitment" &&
                 entityType == "CvDocument" &&
                 role == AppRoles.Candidate &&
                 hasEntityId &&
                 reasonCode is null &&
                 action is ("CvDocumentUploaded" or "CvDocumentContentAccessGranted"))

                ||

                (module == "Recruitment" &&
                 entityType == "CvDocument" &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is null &&
                 action == "CvDocumentContentAccessGranted")

                ||

                (module == "Recruitment" &&
                 entityType == "Vacancy" &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is null &&
                 action is
                    ("VacancyCreated" or
                     "VacancyUpdated" or
                     "VacancyRevisionCreated" or
                     "VacancyPublicationPaused" or
                     "VacancySubmitted" or
                     "VacancyPublished" or
                     "VacancyClosed"))

                ||

                (module == "Recruitment" &&
                 entityType == "Vacancy" &&
                 role == AppRoles.CEO &&
                 hasEntityId &&
                 reasonCode is null &&
                 action is
                    ("VacancyApproved" or
                     "VacancyRejected"))

                ||

                (module == "Accounts" &&
                 entityType == "Account" &&
                 action == "AccountStatusChanged" &&
                 role == AppRoles.HRManager &&
                 hasEntityId &&
                 reasonCode is
                    ("AccountActivated" or
                     "AccountDeactivated"))

                ||

                (module == "Invitations" &&
                 entityType == "AccountInvitation" &&
                 hasEntityId &&
                 reasonCode is null &&
                 (
                     (role == AppRoles.HRManager &&
                      action is
                        ("InvitationIssued" or
                         "InvitationReissued" or
                         "InvitationRevoked"))

                     ||

                     (action == "InvitationAccepted" &&
                      AppRoles.All.Contains(role))
                 ))
            );

        // AI analysis audit events contain identifiers
        // and safe status codes only.
        var isAiAnalysisEvent =
            module == "Recruitment" &&
            entityType == "CvAiAnalysisRun" &&
            hasEntityId &&
            (
                (action == "CvAiAnalysisQueued" &&
                 role == AppRoles.HRManager &&
                 outcome == "success" &&
                 reasonCode is null)

                ||

                (action == "CvAiAnalysisCompleted" &&
                 role == "System" &&
                 outcome == "success" &&
                 reasonCode is null)

                ||

                (action == "CvAiAnalysisFailed" &&
                 role == "System" &&
                 outcome == "failure" &&
                 reasonCode is not null)
            );

        var isEmployeeUpdateEvent =
            module == "Employees" &&
            entityType == "Employee" &&
            action == "EmployeeUpdated" &&
            role == AppRoles.HRManager &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null;

        var isWorkEmailEvent =
            module == "Employees" &&
            entityType == "Employee" &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            (
                (action == "WorkEmailVerificationRequested" &&
                 role == AppRoles.HRManager) ||
                (action == "WorkEmailVerified" &&
                 role == "System")
            );

        var isPolicyEvent =
            module == "Policies" &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            (
                (entityType == "HrPolicy" &&
                 role == AppRoles.HRManager &&
                 action is
                    ("PolicyCreated" or "PolicyDraftUpdated"))

                ||

                (entityType == "HrPolicyVersion" &&
                 role == AppRoles.HRManager &&
                 action == "PolicyPublished")

                ||

                (entityType == "HrPolicyVersion" &&
                 action == "PolicyVersionOpened" &&
                 (role == AppRoles.HRManager ||
                  role == AppRoles.Employee))

                ||

                (entityType == "PolicyAcknowledgement" &&
                 action == "PolicyAcknowledged" &&
                 (role == AppRoles.HRManager ||
                  role == AppRoles.Employee))
            );

        // Interview events contain safe metadata only.
        var isInterviewEvent =
            module == "Recruitment" &&
            entityType == "InterviewRound" &&
            role == AppRoles.HRManager &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            action is
                ("InterviewScheduled" or
                 "InterviewRescheduled" or
                 "InterviewCancelled" or
                 "InterviewFeedbackSaved" or
                 "InterviewCompleted");

        var isInterviewWithdrawalEvent =
            module == "Recruitment" &&
            entityType == "InterviewRound" &&
            role == AppRoles.Candidate &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            action == "InterviewCancelledByWithdrawal";

        var isOfferEvent =
            module == "Recruitment" &&
            entityType == "OfferVersion" &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            (
                (role == AppRoles.HRManager &&
                 action is
                    ("OfferIssued" or
                     "OfferReissued" or
                     "OfferWithdrawn"))
                ||
                (role == AppRoles.Candidate &&
                 action is
                    ("OfferAccepted" or
                     "OfferDeclined" or
                     "OfferInvalidatedByWithdrawal"))
                ||
                (role == "System" &&
                 action == "OfferExpired")
            );


        var isActivationEvent =
            module == "Employees" &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            (
                (
                    entityType ==
                        "ApplicationWorkEmailVerification" &&
                    (
                        (
                            role == AppRoles.HRManager &&
                            action ==
                                "ApplicationWorkEmailVerificationRequested"
                        )
                        ||
                        (
                            role == "System" &&
                            action ==
                                "ApplicationWorkEmailVerified"
                        )
                    )
                )
                ||
                (
                    entityType == "EmployeeActivation" &&
                    role == AppRoles.HRManager &&
                    action == "EmployeeActivated"
                )
            );

        var isOnboardingEvent =
            module == "Onboarding" &&
            entityType == "OnboardingTask" &&
            action == "OnboardingTaskCompleted" &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            (role == AppRoles.HRManager ||
             role == AppRoles.Employee);

        // Calendar policy and holiday audit events.
        // Store safe metadata only.
        var isCalendarEvent =
            module == "Calendar" &&
            role == AppRoles.HRManager &&
            request.ActorUserId.HasValue &&
            request.ActorUserId.Value != Guid.Empty &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            (
                (entityType == "CalendarPolicyVersion" &&
                 action == "CalendarPolicyUpdated")
                ||
                (entityType == "CalendarHoliday" &&
                 action is
                    ("HolidayCreated" or
                     "HolidayUpdated" or
                     "HolidayDeleted"))
            );

        // Leave type policy revision audit events.
        // Store identifiers and safe metadata only.
        var isLeaveTypeEvent =
            module == "Leave" &&
            entityType == "LeaveTypePolicyVersion" &&
            role == AppRoles.HRManager &&
            request.ActorUserId.HasValue &&
            request.ActorUserId.Value != Guid.Empty &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            action is
                ("LeaveTypeCreated" or
                 "LeaveTypeUpdated" or
                 "LeaveTypeArchived");

        // Leave entitlement and balance adjustment audit events.
        // Reference the exact immutable ledger entry.
        var isLeaveEntitlementEvent =
            module == "Leave" &&
            entityType == "LeaveBalanceLedger" &&
            role == AppRoles.HRManager &&
            request.ActorUserId.HasValue &&
            request.ActorUserId.Value != Guid.Empty &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            action is
                ("LeaveEntitlementCreated" or
                 "LeaveBalanceAdjusted");

        // Staff attendance audit events.
        var isAttendanceEvent =
            module == "Attendance" &&
            entityType == "AttendanceSession" &&
            (role == AppRoles.Employee ||
             role == AppRoles.HRManager) &&
            request.ActorUserId.HasValue &&
            request.ActorUserId.Value != Guid.Empty &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            action is
                ("AttendanceClockedIn" or
                 "AttendanceClockedOut");

        var isAttendanceCorrectionEvent =
            module == "Attendance" &&
            entityType == "AttendanceCorrectionRequest" &&
            hasEntityId &&
            outcome == "success" &&
            reasonCode is null &&
            (
                (action == "AttendanceCorrectionSubmitted" &&
                 (role == AppRoles.Employee ||
                  role == AppRoles.HRManager))
                ||
                ((action == "AttendanceCorrectionApproved" ||
                  action == "AttendanceCorrectionRejected") &&
                 (role == AppRoles.HRManager ||
                  role == AppRoles.CEO))
            );

        // Leave management audit events.
        var isLeaveManagementEvent =
            module == "Leave" &&
            entityType == "LeaveRequest" &&
            hasEntityId &&
            outcome == "success" &&
            reasonCode is null &&
            (
                ((action == "LeaveRequestSubmitted" ||
                  action == "LeaveRequestWithdrawn") &&
                 (role == AppRoles.Employee ||
                  role == AppRoles.HRManager))
                ||
                ((action == "LeaveRequestApproved" ||
                  action == "LeaveRequestRejected") &&
                 (role == AppRoles.HRManager ||
                  role == AppRoles.CEO))
            );

        // Approved leave cancellation audit events.
        var isLeaveCancellationEvent =
            module == "Leave" &&
            entityType == "LeaveCancellationRequest" &&
            hasEntityId &&
            outcome == "success" &&
            reasonCode is null &&
            (
                (action == "LeaveCancellationSubmitted" &&
                 (role == AppRoles.Employee ||
                  role == AppRoles.HRManager))
                ||
                ((action == "LeaveCancellationApproved" ||
                  action == "LeaveCancellationRejected") &&
                 (role == AppRoles.HRManager ||
                  role == AppRoles.CEO))
            );

        // Jira connection audit events.
        // Store identifiers and safe metadata only.
        var isJiraConnectionEvent =
            module == "Jira" &&
            entityType == "JiraConnection" &&
            role == AppRoles.HRManager &&
            hasEntityId &&
            outcome == "success" &&
            reasonCode is null &&
            action is
                ("JiraConnectionCreated" or
                 "JiraConnectionUpdated");

        // Jira employee mapping audit events.
        // Store internal identifiers and safe metadata only.
        var isJiraMappingEvent =
            module == "Jira" &&
            entityType == "JiraEmployeeMapping" &&
            role == AppRoles.HRManager &&
            request.ActorUserId.HasValue &&
            request.ActorUserId.Value != Guid.Empty &&
            hasEntityId &&
            outcome == "success" &&
            reasonCode is null &&
            action is
                ("JiraMappingCreated" or
                 "JiraMappingUpdated" or
                 "JiraMappingRemoved");

        // Jira sync queue audit metadata.
        // Never include credentials or Jira issue contents.
        var isJiraSyncRequestEvent =
            module == "Jira" &&
            entityType == "JiraSyncRun" &&
            (role == AppRoles.HRManager ||
             role == AppRoles.Employee) &&
            request.ActorUserId.HasValue &&
            request.ActorUserId.Value != Guid.Empty &&
            hasEntityId &&
            outcome == "success" &&
            reasonCode is null &&
            action == "JiraSyncRequested";

        var isJiraSyncTerminalEvent =
            module == "Jira" &&
            entityType == "JiraSyncRun" &&
            (role == AppRoles.HRManager ||
             role == AppRoles.Employee) &&
            request.ActorUserId.HasValue &&
            request.ActorUserId.Value != Guid.Empty &&
            hasEntityId &&
            reasonCode is null &&
            ((action == "JiraSyncCompleted" &&
              outcome == "success") ||
             (action == "JiraSyncFailed" &&
              outcome == "failure") ||
             (action == "JiraSyncSuperseded" &&
              outcome == "failure"));

        var isRetentionBlockedEvent =
            module == "Privacy" &&
            entityType == "ProcessingPolicy" &&
            action == "RetentionExecutionBlocked" &&
            role == AppRoles.HRManager &&
            outcome == "denied" &&
            hasEntityId &&
            reasonCode == "retention_integration_pending";

        // Initial accounts are created by the trusted
        // installation command, not by a public HTTP request.
        var isInitialAccountEvent =
            module == "Accounts" &&
            entityType == "Account" &&
            action == "InitialAccountCreated" &&
            role == "System" &&
            request.ActorUserId is null &&
            outcome == "success" &&
            hasEntityId &&
            reasonCode is null &&
            request.CorrelationId.HasValue &&
            request.CorrelationId.Value != Guid.Empty;

        if (!isInitialAccountEvent &&
            !isRetentionBlockedEvent &&
            !isJiraSyncTerminalEvent &&
            !isJiraSyncRequestEvent &&
            !isJiraMappingEvent &&
            !isJiraConnectionEvent &&
            !isLeaveCancellationEvent &&
            !isLeaveManagementEvent &&
            !isAttendanceCorrectionEvent &&
            !isAttendanceEvent &&
            !isLeaveEntitlementEvent &&
            !isLeaveTypeEvent &&
            !isCalendarEvent &&
            !isOnboardingEvent &&
            !isActivationEvent &&
            !isOfferEvent &&
            !isAllowedEvent &&
            !isInterviewEvent &&
            !isInterviewWithdrawalEvent &&
            !isWorkEmailEvent &&
            !isAiAnalysisEvent &&
            !isEmployeeUpdateEvent &&
            !isPolicyEvent)
        {
            throw new ArgumentException(
                "Audit event is not approved.");
        }

        // Conservative visibility policy.
        // HR can access approved employee audit metadata.
        // CEO visibility remains restricted.

        var isDepartmentEvent =
            module == "Departments" &&
            entityType == "Department" &&
            role == AppRoles.HRManager &&
            outcome == "success" &&
            request.EntityId.HasValue &&
            request.EntityId != Guid.Empty &&
            action is
                ("DepartmentCreated" or
                 "DepartmentUpdated" or
                 "DepartmentArchived");

        var isCompanyEvent =
            module == "Company" &&
            entityType == "CompanySettings" &&
            role == AppRoles.HRManager &&
            outcome == "success" &&
            action == "CompanySettingsUpdated";

        var auditEvent = new AuditEvent
        {
            Id = Guid.NewGuid(),

            ActorUserId = request.ActorUserId,

            ActorRole = role,

            Module = module,

            Action = action,

            EntityType = entityType,

            EntityId = request.EntityId,

            Outcome = outcome,

            ReasonCode = reasonCode,

            IsHrVisible =
                isJiraSyncTerminalEvent ||
                isJiraSyncRequestEvent ||
                isJiraMappingEvent ||
                isJiraConnectionEvent ||
                (isLeaveCancellationEvent &&
                 role != AppRoles.CEO) ||
                (isLeaveManagementEvent &&
                 role != AppRoles.CEO) ||
                (isAttendanceCorrectionEvent &&
                 role != AppRoles.CEO) ||
                isAttendanceEvent ||
                isLeaveEntitlementEvent ||
                isLeaveTypeEvent ||
                isCalendarEvent ||
                isDepartmentEvent ||
                isCompanyEvent ||
                isEmployeeUpdateEvent ||
                (isWorkEmailEvent &&
                 role == AppRoles.HRManager),

            IsCeoVisible =
                (isLeaveCancellationEvent &&
                 (role == AppRoles.CEO ||
                  (role == AppRoles.HRManager &&
                   action == "LeaveCancellationSubmitted"))) ||
                (isLeaveManagementEvent &&
                 (role == AppRoles.CEO ||
                  (role == AppRoles.HRManager &&
                   (action == "LeaveRequestSubmitted" ||
                    action == "LeaveRequestWithdrawn")))) ||
                (isAttendanceCorrectionEvent &&
                 (role == AppRoles.CEO ||
                  (role == AppRoles.HRManager &&
                   action == "AttendanceCorrectionSubmitted"))) ||
                isDepartmentEvent || isCompanyEvent,

            CorrelationId =
                request.CorrelationId is Guid correlationId &&
                correlationId != Guid.Empty
                    ? correlationId
                    : Guid.NewGuid(),

            CreatedAtUtc = DateTime.UtcNow
        };

        // Stage only. No independent SaveChanges call.
        // The business operation owns the transaction.
        _db.AuditEvents.Add(auditEvent);

        return auditEvent.Id;
    }
}
