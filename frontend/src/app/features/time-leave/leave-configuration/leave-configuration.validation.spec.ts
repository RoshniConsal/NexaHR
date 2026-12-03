import { describe, expect, it } from 'vitest';

import {
  validLeaveYear,
  validLeaveTypeName,
  validDescription,
  validLeaveTypeReason,
  validEntitlementReason,
  validOpeningAllowance,
  adjustedBalance,
  canSetOpeningAllowance,
  canAdjustAllowance,
  validApprovalContext,
  MAX_LEAVE_DAYS,
} from './leave-configuration.validation';

import type {
  LeaveBalanceItem,
} from './leave-configuration.models';

const missing: LeaveBalanceItem = {
  leaveTypeId: 'type-1',
  leaveTypeName: 'Annual leave',
  isPaid: true,
  isActive: true,
  hasEntitlement: false,
  openingAllowanceDays: null,
  remainingDays: null,
  rowVersion: null,
};

const configured: LeaveBalanceItem = {
  ...missing,
  hasEntitlement: true,
  openingAllowanceDays: 14,
  remainingDays: 10,
  rowVersion: 'AAAAAAAAAAA=',
};

describe('Leave configuration validation', () => {
  it('validates calendar years', () => {
    expect(validLeaveYear(2026)).toBe(true);
    expect(validLeaveYear(0)).toBe(false);
    expect(validLeaveYear(10000)).toBe(false);
    expect(validLeaveYear(2026.5)).toBe(false);
  });

  it('requires a valid leave type name', () => {
    expect(validLeaveTypeName('Annual leave')).toBe(true);
    expect(validLeaveTypeName('   ')).toBe(false);
    expect(validLeaveTypeName('a'.repeat(151))).toBe(false);
    expect(validLeaveTypeName('Annual\nLeave')).toBe(false);
  });

  it('validates optional descriptions', () => {
    expect(validDescription('')).toBe(true);
    expect(validDescription('a'.repeat(501))).toBe(false);
  });

  it('requires a change reason', () => {
    expect(validLeaveTypeReason('Policy revision')).toBe(true);
    expect(validLeaveTypeReason(' ')).toBe(false);
    expect(validLeaveTypeReason('a'.repeat(501))).toBe(false);
  });

  it('rejects control characters in entitlement reasons', () => {
    expect(validEntitlementReason('Annual allocation')).toBe(true);
    expect(validEntitlementReason('Annual\nallocation')).toBe(false);
  });

  it('permits explicit zero allowance', () => {
    expect(validOpeningAllowance(0)).toBe(true);
    expect(validOpeningAllowance(14)).toBe(true);
  });

  it('rejects invalid opening allowances', () => {
    expect(validOpeningAllowance(-1)).toBe(false);
    expect(validOpeningAllowance(1.5)).toBe(false);
    expect(validOpeningAllowance(MAX_LEAVE_DAYS + 1)).toBe(false);
  });

  it('calculates positive and negative adjustments', () => {
    expect(adjustedBalance(10, 2)).toBe(12);
    expect(adjustedBalance(10, -2)).toBe(8);
    expect(adjustedBalance(10, -10)).toBe(0);
  });

  it('rejects zero, negative-result and overflowing adjustments', () => {
    expect(adjustedBalance(10, 0)).toBeNull();
    expect(adjustedBalance(10, -11)).toBeNull();
    expect(adjustedBalance(MAX_LEAVE_DAYS, 1)).toBeNull();
    expect(adjustedBalance(10, 0.5)).toBeNull();
  });

  it('allows HR to configure a missing entitlement', () => {
    expect(canSetOpeningAllowance('HRManager', missing)).toBe(true);
    expect(canSetOpeningAllowance('HRManager', configured)).toBe(false);
  });

  it('blocks non-HR and archived opening allowance operations', () => {
    expect(canSetOpeningAllowance('Employee', missing)).toBe(false);
    expect(canSetOpeningAllowance('CEO', missing)).toBe(false);
    expect(canSetOpeningAllowance('HRManager', {
      ...missing, isActive: false,
    })).toBe(false);
  });

  it('requires an existing entitlement for adjustments', () => {
    expect(canAdjustAllowance('HRManager', configured)).toBe(true);
    expect(canAdjustAllowance('HRManager', missing)).toBe(false);
  });

  it('blocks unauthorized or invalid-version adjustments', () => {
    expect(canAdjustAllowance('Employee', configured)).toBe(false);
    expect(canAdjustAllowance('CEO', configured)).toBe(false);
    expect(canAdjustAllowance('HRManager', {
      ...configured, rowVersion: 'invalid',
    })).toBe(false);
    expect(canAdjustAllowance('HRManager', {
      ...configured, isActive: false,
    })).toBe(false);
  });

  it('validates independent approval context', () => {
    const id = '12345678-1234-1234-1234-123456789abc';

    expect(validApprovalContext({})).toBe(true);
    expect(validApprovalContext({
      approvalRequestId: id,
    })).toBe(true);
    expect(validApprovalContext({
      cancellationRequestId: id,
    })).toBe(true);
    expect(validApprovalContext({
      approvalRequestId: id,
      cancellationRequestId: id,
    })).toBe(false);
    expect(validApprovalContext({
      approvalRequestId: '00000000-0000-0000-0000-000000000000',
    })).toBe(false);
  });
});

describe('Paid entitlement restrictions', () => {
  it('blocks opening allowance for unpaid leave', () => {
    expect(canSetOpeningAllowance('HRManager', {
      ...missing,
      isPaid: false,
    })).toBe(false);
  });

  it('blocks balance adjustments for unpaid leave', () => {
    expect(canAdjustAllowance('HRManager', {
      ...configured,
      isPaid: false,
    })).toBe(false);
  });
});
