export interface LeaveType {
  id: string;
  name: string;
  description: string | null;
  isPaid: boolean;
  isActive: boolean;
  policyVersionId: string;
  policyVersionNumber: number;
  policyCreatedAtUtc: string;
  rowVersion: string;
}

export interface CreateLeaveTypeRequest {
  name: string;
  description?: string | null;
  isPaid: boolean;
  changeReason: string;
}

export interface UpdateLeaveTypeRequest {
  name?: string;
  description?: string | null;
  clearDescription?: boolean;
  isPaid?: boolean;
  changeReason: string;
  rowVersion: string;
}

export interface ArchiveLeaveTypeRequest {
  changeReason: string;
  rowVersion: string;
}

export interface LeaveTypeAffectedRequest {
  requestId: string;
  employeeId: string;
  startDate: string;
  endDate: string;
  requestedDays: number;
  impactReason: string;
  requiresRevalidation: boolean;
}

export interface LeaveTypeChange {
  leaveType: LeaveType;
  affectedPendingRequestCount: number;
  affectedPendingRequests: LeaveTypeAffectedRequest[];
  warnings: string[];
}

export interface LeaveEntitlement {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  leaveTypeName: string;
  isLeaveTypeActive: boolean;
  leaveYear: number;
  openingAllowanceDays: number;
  remainingDays: number;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  rowVersion: string;
}

export interface LeaveLedgerEntry {
  id: string;
  leaveEntitlementId: string;
  employeeId: string;
  leaveTypeId: string;
  leaveYear: number;
  entryType: string;
  daysDelta: number;
  balanceBeforeDays: number;
  balanceAfterDays: number;
  reason: string | null;
  leaveRequestId: string | null;
  leaveDecisionId: string | null;
  leaveCancellationDecisionId: string | null;
  createdByUserId: string | null;
  createdAtUtc: string;
}

export interface LeaveEntitlementChange {
  entitlement: LeaveEntitlement;
  ledgerEntry: LeaveLedgerEntry;
}

export interface LeaveBalanceItem {
  leaveTypeId: string;
  leaveTypeName: string;
  isPaid: boolean;
  isActive: boolean;
  hasEntitlement: boolean;
  openingAllowanceDays: number | null;
  remainingDays: number | null;
  rowVersion: string | null;
}

export interface EmployeeLeaveBalances {
  employeeId: string;
  leaveYear: number;
  balances: LeaveBalanceItem[];
}

export interface LeaveLedgerPage {
  employeeId: string;
  leaveYear: number;
  leaveTypeId: string | null;
  page: number;
  pageSize: number;
  totalCount: number;
  entries: LeaveLedgerEntry[];
}

export interface LeaveApprovalContext {
  approvalRequestId?: string;
  cancellationRequestId?: string;
}

export interface LeaveBalanceQuery
  extends LeaveApprovalContext {
  year?: number;
}

export interface LeaveEntitlementQuery
  extends LeaveBalanceQuery {
  employeeId?: string;
  leaveTypeId?: string;
}

export interface LeaveLedgerQuery
  extends LeaveBalanceQuery {
  leaveTypeId?: string;
  page?: number;
  pageSize?: number;
}

export interface SetLeaveEntitlementRequest {
  openingAllowanceDays: number;
  reason: string;
}

export interface AdjustLeaveEntitlementRequest {
  daysDelta: number;
  reason: string;
  rowVersion: string;
}
