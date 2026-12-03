import {
  validRowVersion,
} from '../attendance-corrections/attendance-correction.validation';

import type {
  LeaveApprovalContext,
  LeaveBalanceItem,
} from './leave-configuration.models';

export const MAX_LEAVE_DAYS = 2147483647;

export function validLeaveYear(year: number): boolean {
  return Number.isInteger(year)
    && year >= 1
    && year <= 9999;
}

export function validLeaveTypeName(name: string): boolean {
  const value = name.trim();

  return value.length >= 1
    && value.length <= 150
    && value.toUpperCase().length <= 150
    && !/[\u0000-\u001f\u007f-\u009f]/.test(value);
}

export function validDescription(value: string): boolean {
  return value.trim().length <= 500;
}

export function validLeaveTypeReason(reason: string): boolean {
  const value = reason.trim();

  return value.length >= 1
    && value.length <= 500;
}

export function validEntitlementReason(reason: string): boolean {
  return validLeaveTypeReason(reason)
    && !/[\u0000-\u001f\u007f-\u009f]/.test(reason.trim());
}

export function validOpeningAllowance(days: number): boolean {
  return Number.isInteger(days)
    && days >= 0
    && days <= MAX_LEAVE_DAYS;
}

export function adjustedBalance(
  current: number,
  delta: number,
): number | null {
  if (!validOpeningAllowance(current)
      || !Number.isInteger(delta)
      || delta === 0
      || delta < -2147483648
      || delta > MAX_LEAVE_DAYS) {
    return null;
  }

  const result = current + delta;

  return validOpeningAllowance(result) ? result : null;
}

export function canSetOpeningAllowance(
  role: string,
  balance: LeaveBalanceItem,
): boolean {
  return role === 'HRManager'
    && balance.isActive
    && balance.isPaid
    && !balance.hasEntitlement
    && balance.openingAllowanceDays === null
    && balance.remainingDays === null
    && balance.rowVersion === null;
}

export function canAdjustAllowance(
  role: string,
  balance: LeaveBalanceItem,
): boolean {
  return role === 'HRManager'
    && balance.isActive
    && balance.isPaid
    && balance.hasEntitlement
    && balance.remainingDays !== null
    && validOpeningAllowance(balance.remainingDays)
    && typeof balance.rowVersion === 'string'
    && validRowVersion(balance.rowVersion);
}

export function validApprovalContext(
  context: LeaveApprovalContext,
): boolean {
  const approval = context.approvalRequestId;
  const cancellation = context.cancellationRequestId;

  const validId = (id: string | undefined): boolean =>
    id === undefined || (
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
      && id !== '00000000-0000-0000-0000-000000000000'
    );

  return validId(approval)
    && validId(cancellation)
    && !(approval && cancellation);
}
