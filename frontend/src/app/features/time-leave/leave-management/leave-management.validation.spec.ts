import { describe, expect, it } from 'vitest';

import type {
  LeaveRequestSummary,
  LeaveCancellationSummary,
  LeaveDecisionRequest,
  LeavePreview,
} from './leave-management.models';

import {
  validLeaveId,
  validLeaveDate,
  allowedLeaveScopes,
  validLeaveDates,
  validLeaveReason,
  previewMatches,
  canWithdrawLeave,
  canRequestLeaveCancellation,
  canDecideLeave,
  canDecideLeaveCancellation,
  validLeaveDecision,
} from './leave-management.validation';

const id = '11111111-1111-1111-1111-111111111111';
const employeeId = '22222222-2222-2222-2222-222222222222';
const rowVersion = 'AAAAAAAAAAA=';
const today = '2026-12-03';
const joining = '2026-01-01';

const draft = {
  leaveTypeId: id,
  startDate: '2026-12-10',
  endDate: '2026-12-12',
};

const request: LeaveRequestSummary = {
  id,
  employeeId,
  employeeNumber: 'EMP-001',
  employeeName: 'Test Employee',
  leaveTypeId: id,
  leaveTypeName: 'Annual leave',
  isPaid: true,
  leaveYear: 2026,
  startDate: draft.startDate,
  endDate: draft.endDate,
  requestedDays: 2,
  status: 'Pending',
  requesterRole: 'Employee',
  requiredApproverRole: 'HRManager',
  requiresRevalidation: false,
  createdAtUtc: '2026-12-03T00:00:00Z',
  updatedAtUtc: null,
  cancelledAtUtc: null,
  rowVersion,
  latestCancellation: null,
};

const cancellation: LeaveCancellationSummary = {
  id: '33333333-3333-3333-3333-333333333333',
  leaveRequestId: id,
  status: 'Pending',
  requesterRole: 'Employee',
  requiredApproverRole: 'HRManager',
  createdAtUtc: '2026-12-03T00:00:00Z',
  updatedAtUtc: null,
  rowVersion,
};

const decision: LeaveDecisionRequest = {
  decision: 'Approved',
  rowVersion,
  idempotencyKey: 'decision-test-key',
};

describe('Leave management validation', () => {
  it('validates non-empty GUIDs', () => {
    expect(validLeaveId(id)).toBe(true);
    expect(validLeaveId('invalid')).toBe(false);
    expect(validLeaveId(
      '00000000-0000-0000-0000-000000000000',
    )).toBe(false);
  });

  it('validates actual calendar dates', () => {
    expect(validLeaveDate('2028-02-29')).toBe(true);
    expect(validLeaveDate('2026-02-29')).toBe(false);
    expect(validLeaveDate('0000-01-01')).toBe(false);
  });

  it('enforces role scopes', () => {
    expect(allowedLeaveScopes('Employee')).toEqual(['Own']);
    expect(allowedLeaveScopes('HRManager')).toEqual(['Own', 'Inbox']);
    expect(allowedLeaveScopes('CEO')).toEqual(['Inbox']);
    expect(allowedLeaveScopes('Candidate')).toEqual([]);
  });

  it('allows valid same-year leave', () => {
    expect(validLeaveDates(draft, joining, today)).toBe(true);
  });

  it('rejects reversed dates', () => {
    expect(validLeaveDates({
      ...draft, endDate: '2026-12-09',
    }, joining, today)).toBe(false);
  });

  it('rejects cross-year leave', () => {
    expect(validLeaveDates({
      ...draft, endDate: '2027-01-01',
    }, joining, today)).toBe(false);
  });

  it('rejects leave before joining', () => {
    expect(validLeaveDates(
      draft, '2026-12-11', today,
    )).toBe(false);
  });

  it('rejects past leave', () => {
    expect(validLeaveDates(
      draft, joining, '2026-12-11',
    )).toBe(false);
  });

  it('allows same-day leave', () => {
    expect(validLeaveDates({
      ...draft, startDate: today, endDate: today,
    }, joining, today)).toBe(true);
  });

  it('validates optional and mandatory reasons', () => {
    expect(validLeaveReason(null)).toBe(true);
    expect(validLeaveReason(' ', true)).toBe(false);
    expect(validLeaveReason('Valid reason', true)).toBe(true);
    expect(validLeaveReason('a'.repeat(1001))).toBe(false);
  });

  it('requires an eligible matching preview', () => {
    const preview = {
      ...draft,
      employeeId,
      leaveYear: 2026,
      workingDays: 2,
      isEligible: true,
    } as LeavePreview;

    expect(previewMatches(preview, draft, employeeId)).toBe(true);

    expect(previewMatches({
      ...preview, isEligible: false,
    }, draft, employeeId)).toBe(false);

    expect(previewMatches({
      ...preview, endDate: '2026-12-13',
    }, draft, employeeId)).toBe(false);

    expect(previewMatches(
      preview, draft, 'another-employee',
    )).toBe(false);
  });

  it('allows own pending withdrawal only', () => {
    expect(canWithdrawLeave(
      'Employee', 'Own', request, employeeId,
    )).toBe(true);

    expect(canWithdrawLeave(
      'Employee', 'Own', request, 'other',
    )).toBe(false);

    expect(canWithdrawLeave(
      'HRManager', 'Inbox', request, employeeId,
    )).toBe(false);
  });

  it('blocks withdrawal of approved leave', () => {
    expect(canWithdrawLeave(
      'Employee', 'Own',
      { ...request, status: 'Approved' },
      employeeId,
    )).toBe(false);
  });

  it('allows future approved leave cancellation', () => {
    expect(canRequestLeaveCancellation(
      'Employee', 'Own',
      { ...request, status: 'Approved' },
      employeeId, today,
    )).toBe(true);
  });

  it('blocks cancellation on the start date', () => {
    expect(canRequestLeaveCancellation(
      'Employee', 'Own',
      { ...request, status: 'Approved' },
      employeeId, draft.startDate,
    )).toBe(false);
  });

  it('blocks duplicate pending cancellation', () => {
    expect(canRequestLeaveCancellation(
      'Employee', 'Own',
      {
        ...request,
        status: 'Approved',
        latestCancellation: cancellation,
      },
      employeeId, today,
    )).toBe(false);
  });

  it('allows independent HR decisions', () => {
    expect(canDecideLeave(
      'HRManager', 'Inbox', request, 'other',
    )).toBe(true);
  });

  it('blocks self-approval', () => {
    expect(canDecideLeave(
      'HRManager', 'Inbox', request, employeeId,
    )).toBe(false);
  });

  it('requires CEO decisions for HR requests', () => {
    const hrRequest: LeaveRequestSummary = {
      ...request,
      requesterRole: 'HRManager',
      requiredApproverRole: 'CEO',
    };

    expect(canDecideLeave(
      'CEO', 'Inbox', hrRequest, null,
    )).toBe(true);

    expect(canDecideLeave(
      'HRManager', 'Inbox', hrRequest, 'other',
    )).toBe(false);
  });

  it('validates independent cancellation decisions', () => {
    const approved: LeaveRequestSummary = {
      ...request, status: 'Approved',
    };

    expect(canDecideLeaveCancellation(
      'HRManager', 'Inbox', approved,
      cancellation, 'other',
    )).toBe(true);

    expect(canDecideLeaveCancellation(
      'HRManager', 'Inbox', approved,
      { ...cancellation, leaveRequestId: 'other' },
      'other',
    )).toBe(false);
  });

  it('requires a rejection comment', () => {
    expect(validLeaveDecision(decision)).toBe(true);

    expect(validLeaveDecision({
      ...decision, decision: 'Rejected',
    })).toBe(false);

    expect(validLeaveDecision({
      ...decision,
      decision: 'Rejected',
      comment: 'Reason for rejection',
    })).toBe(true);
  });

  it('requires valid concurrency and idempotency values', () => {
    expect(validLeaveDecision({
      ...decision, rowVersion: 'invalid',
    })).toBe(false);

    expect(validLeaveDecision({
      ...decision, idempotencyKey: '',
    })).toBe(false);

    expect(validLeaveDecision({
      ...decision, idempotencyKey: 'a'.repeat(129),
    })).toBe(false);
  });
});
