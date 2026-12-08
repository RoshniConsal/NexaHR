import type {
  LeaveScope,
  LeavePreviewRequest,
  LeavePreview,
  LeaveRequestSummary,
  LeaveCancellationSummary,
  LeaveDecisionRequest,
} from './leave-management.models';

import {
  validRowVersion,
} from '../attendance-corrections/attendance-correction.validation';

import {
  businessDateInColombo,
} from '../attendance/attendance.models';

export function validLeaveId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    .test(value)
    && value !== '00000000-0000-0000-0000-000000000000';
}

export function validLeaveDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)
      || value.startsWith('0000')) return false;

  const date = new Date(`${value}T00:00:00Z`);

  return Number.isFinite(date.getTime())
    && date.toISOString().slice(0, 10) === value;
}

export function allowedLeaveScopes(role: string): LeaveScope[] {
  switch (role) {
    case 'Employee': return ['Own'];
    case 'HRManager': return ['Own', 'Inbox'];
    case 'CEO': return ['Inbox'];
    default: return [];
  }
}

export function validLeaveDates(
  request: LeavePreviewRequest,
  joiningDate: string,
  today = businessDateInColombo(),
): boolean {
  return validLeaveId(request.leaveTypeId)
    && validLeaveDate(request.startDate)
    && validLeaveDate(request.endDate)
    && validLeaveDate(joiningDate)
    && validLeaveDate(today)
    && request.endDate >= request.startDate
    && request.startDate.slice(0, 4)
       === request.endDate.slice(0, 4)
    && request.startDate >= joiningDate
    && request.startDate >= today;
}

export function validLeaveReason(
  reason: string | null | undefined,
  required = false,
): boolean {
  if (reason == null) return !required;

  return reason.length <= 1000
    && (!required || reason.trim().length > 0);
}

export function previewMatches(
  preview: LeavePreview,
  request: LeavePreviewRequest,
  employeeId: string,
): boolean {
  return preview.employeeId === employeeId
    && preview.leaveTypeId === request.leaveTypeId
    && preview.startDate === request.startDate
    && preview.endDate === request.endDate
    && preview.leaveYear === Number(request.startDate.slice(0, 4))
    && Number.isInteger(preview.workingDays)
    && preview.workingDays > 0
    && preview.isEligible === true;
}

export function canWithdrawLeave(
  role: string,
  scope: LeaveScope,
  request: LeaveRequestSummary,
  ownEmployeeId: string | null,
): boolean {
  return (role === 'Employee' || role === 'HRManager')
    && scope === 'Own'
    && !!ownEmployeeId
    && request.employeeId === ownEmployeeId
    && request.status === 'Pending'
    && validRowVersion(request.rowVersion);
}

export function canRequestLeaveCancellation(
  role: string,
  scope: LeaveScope,
  request: LeaveRequestSummary,
  ownEmployeeId: string | null,
  today = businessDateInColombo(),
): boolean {
  return (role === 'Employee' || role === 'HRManager')
    && scope === 'Own'
    && !!ownEmployeeId
    && request.employeeId === ownEmployeeId
    && request.status === 'Approved'
    && validLeaveDate(request.startDate)
    && validLeaveDate(today)
    && request.startDate > today
    && request.latestCancellation?.status !== 'Pending'
    && validRowVersion(request.rowVersion);
}

function independentRole(
  role: string,
  requesterRole: string,
  requiredApproverRole: string,
): boolean {
  return role === requiredApproverRole
    && (
      (role === 'HRManager' && requesterRole === 'Employee')
      || (role === 'CEO' && requesterRole === 'HRManager')
    );
}

export function canDecideLeave(
  role: string,
  scope: LeaveScope,
  request: LeaveRequestSummary,
  ownEmployeeId: string | null,
): boolean {
  return scope === 'Inbox'
    && request.status === 'Pending'
    && request.employeeId !== ownEmployeeId
    && independentRole(
      role,
      request.requesterRole,
      request.requiredApproverRole,
    )
    && validRowVersion(request.rowVersion);
}

export function canDecideLeaveCancellation(
  role: string,
  scope: LeaveScope,
  request: LeaveRequestSummary,
  cancellation: LeaveCancellationSummary,
  ownEmployeeId: string | null,
): boolean {
  return scope === 'Inbox'
    && request.status === 'Approved'
    && request.employeeId !== ownEmployeeId
    && cancellation.leaveRequestId === request.id
    && cancellation.status === 'Pending'
    && independentRole(
      role,
      cancellation.requesterRole,
      cancellation.requiredApproverRole,
    )
    && validRowVersion(cancellation.rowVersion);
}

export function validLeaveDecision(
  request: LeaveDecisionRequest,
): boolean {
  return (
    request.decision === 'Approved'
    || request.decision === 'Rejected'
  )
    && validLeaveReason(
      request.comment,
      request.decision === 'Rejected',
    )
    && validRowVersion(request.rowVersion)
    && typeof request.idempotencyKey === 'string'
    && request.idempotencyKey.length <= 128
    && request.idempotencyKey.trim().length > 0
    && !/[\u0000-\u001f\u007f-\u009f]/
      .test(request.idempotencyKey);
}
