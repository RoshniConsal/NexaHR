import type {
  AttendanceLocation,
} from '../attendance/attendance.models';

export type CorrectionScope = 'Own' | 'Inbox';

export type CorrectionStatus =
  'Pending' | 'Approved' | 'Rejected';

export type CorrectionDecision =
  'Approved' | 'Rejected';

export interface CorrectionQuery {
  scope: CorrectionScope;
  employeeId?: string;
  status?: CorrectionStatus;
  fromDate?: string;
  toDate?: string;
  page: number;
  pageSize: number;
}

export interface CreateCorrectionRequest {
  businessDate: string;
  attendanceId: string | null;
  originalAttendanceRowVersion: string | null;
  proposedClockInAt: string;
  proposedClockOutAt: string | null;
  location: AttendanceLocation;
  reason: string;
}

export interface CorrectionDecisionRequest {
  decision: CorrectionDecision;
  comment: string | null;
  rowVersion: string;
  idempotencyKey?: string;
}

export interface CorrectionSnapshot {
  id: string;
  snapshotKind: string;
  recordExists: boolean;
  businessDate: string;
  clockInAtUtc: string | null;
  clockOutAtUtc: string | null;
  location: string | null;
  calendarPolicyVersionId: string | null;
  isWorkingDay: boolean | null;
  isLate: boolean | null;
  isAttendanceOnApprovedLeave: boolean | null;
  attendanceRowVersion: string | null;
  createdAtUtc: string;
}

export interface CorrectionDecisionResponse {
  id: string;
  decision: CorrectionDecision;
  comment: string | null;
  decidedByRole: string;
  decidedAtUtc: string;
  originalSnapshotId: string;
  proposedSnapshotId: string;
  appliedSnapshotId: string | null;
  appliedAttendanceSessionId: string | null;
}

export interface CorrectionSummary {
  id: string;
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  attendanceId: string | null;
  businessDate: string;
  status: CorrectionStatus;
  requesterRole: string;
  requiredApproverRole: string;
  originalRecordExists: boolean;
  requiresRevalidation: boolean;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  rowVersion: string;
}

export interface CorrectionDetail {
  request: CorrectionSummary;
  reason: string;
  original: CorrectionSnapshot;
  proposed: CorrectionSnapshot;
  applied: CorrectionSnapshot | null;
  decision: CorrectionDecisionResponse | null;
}

export interface CorrectionPage {
  page: number;
  pageSize: number;
  totalCount: number;
  items: CorrectionSummary[];
}

export interface CorrectionDraft {
  businessDate: string;
  clockIn: string;
  clockOut: string;
  location: AttendanceLocation;
  reason: string;
}
