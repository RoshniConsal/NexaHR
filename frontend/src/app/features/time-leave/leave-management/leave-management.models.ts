export type LeaveScope = 'Own' | 'Inbox';

export type LeaveStatus =
  'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

export type LeaveDecision = 'Approved' | 'Rejected';

export interface LeavePreviewRequest {
  leaveTypeId: string;
  startDate: string;
  endDate: string;
}

export interface CreateLeaveRequest extends LeavePreviewRequest {
  reason?: string | null;
}

export interface LeaveRequestQuery {
  scope?: LeaveScope;
  employeeId?: string;
  leaveTypeId?: string;
  year?: number;
  status?: LeaveStatus;
  fromDate?: string;
  toDate?: string;
  requiresRevalidation?: boolean;
  page?: number;
  pageSize?: number;
}

export interface LeaveDecisionRequest {
  decision: LeaveDecision;
  comment?: string | null;
  rowVersion: string;
  idempotencyKey: string;
}

export interface PendingLeaveCancellationRequest {
  rowVersion: string;
}

export interface CreateLeaveCancellationRequest {
  reason: string;
  rowVersion: string;
}

export interface LeaveCalculationDay {
  date: string;
  calendarPolicyVersionId: string;
  isWorkingDay: boolean;
}

export interface LeaveEligibilityIssue {
  code: string;
  message: string;
}

export interface LeavePreview {
  employeeId: string;
  leaveTypeId: string;
  leaveTypeName: string;
  leaveTypePolicyVersionId: string;
  leaveTypePolicyVersionNumber: number;
  isPaid: boolean;
  leaveYear: number;
  startDate: string;
  endDate: string;
  calendarDays: number;
  workingDays: number;
  nonWorkingDays: number;
  leaveEntitlementId: string | null;
  availableBalanceDays: number | null;
  projectedBalanceDays: number | null;
  isEligible: boolean;
  issues: LeaveEligibilityIssue[];
  days: LeaveCalculationDay[];
  calculatedAtUtc: string;
}

export interface LeaveCalculationSnapshot {
  id: string;
  revisionNumber: number;
  startDate: string;
  endDate: string;
  calculatedDays: number;
  leaveTypePolicyVersionId: string;
  calendarPolicyVersionId: string;
  days: LeaveCalculationDay[];
  createdAtUtc: string;
}

export interface LeaveDecisionRecord {
  id: string;
  decision: LeaveDecision;
  comment: string | null;
  decidedByRole: string;
  decidedAtUtc: string;
  leaveCalculationSnapshotId: string;
  previousBalanceDays: number | null;
  resultingBalanceDays: number | null;
}

export interface LeaveCancellationSummary {
  id: string;
  leaveRequestId: string;
  status: string;
  requesterRole: string;
  requiredApproverRole: string;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  rowVersion: string;
}

export interface LeaveRequestSummary {
  id: string;
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  leaveTypeId: string;
  leaveTypeName: string;
  isPaid: boolean;
  leaveYear: number;
  startDate: string;
  endDate: string;
  requestedDays: number;
  status: LeaveStatus;
  requesterRole: string;
  requiredApproverRole: string;
  requiresRevalidation: boolean;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  cancelledAtUtc: string | null;
  rowVersion: string;
  latestCancellation: LeaveCancellationSummary | null;
}

export interface LeaveRequestDetail {
  request: LeaveRequestSummary;
  reason: string | null;
  calculationSnapshots: LeaveCalculationSnapshot[];
  decision: LeaveDecisionRecord | null;
  cancellationHistory: LeaveCancellationSummary[];
}

export interface LeaveRequestPage {
  page: number;
  pageSize: number;
  totalCount: number;
  items: LeaveRequestSummary[];
}

export interface LeaveApprovalImpact {
  leaveRequestId: string;
  rowVersion: string;
  submittedDays: number;
  recalculatedDays: number;
  requiresRevalidation: boolean;
  calculationChanged: boolean;
  canApprove: boolean;
  currentCalculation: LeavePreview;
}

export interface LeaveCancellationDecisionRecord {
  id: string;
  decision: LeaveDecision;
  comment: string | null;
  decidedByRole: string;
  decidedAtUtc: string;
  restoredDays: number;
  previousBalanceDays: number | null;
  resultingBalanceDays: number | null;
}

export interface LeaveCancellationImpact {
  leaveYear: number;
  originallyApprovedDays: number;
  restorableDays: number;
  currentBalanceDays: number | null;
  projectedBalanceDays: number | null;
  canApprove: boolean;
  issues: LeaveEligibilityIssue[];
  calculatedAtUtc: string;
}

export interface LeaveCancellationDetail {
  cancellation: LeaveCancellationSummary;
  leaveRequest: LeaveRequestSummary;
  reason: string;
  decision: LeaveCancellationDecisionRecord | null;
  restorationPreview: LeaveCancellationImpact | null;
}
