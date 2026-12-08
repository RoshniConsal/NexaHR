import { describe, expect, it } from 'vitest';

import {
  allowedCorrectionScopes,
  canSubmitCorrection,
  canDecideCorrection,
  colomboTimeToIso,
  buildCorrectionRequest,
  validRowVersion,
  validateDecision,
} from './attendance-correction.validation';

import type {
  CorrectionDraft,
  CorrectionSummary,
} from './attendance-correction.models';

import type {
  AttendanceSessionResponse,
} from '../attendance/attendance.models';

const token = 'AAAAAAAAAAE=';

const now = new Date('2026-12-03T15:00:00Z');

const draft: CorrectionDraft = {
  businessDate: '2026-12-02',
  clockIn: '09:00',
  clockOut: '17:00',
  location: 'Office',
  reason: 'Forgot to clock out.',
};

const summary: CorrectionSummary = {
  id: 'correction-1',
  employeeId: 'employee-1',
  employeeNumber: 'EMP-001',
  employeeName: 'Test Employee',
  attendanceId: null,
  businessDate: draft.businessDate,
  status: 'Pending',
  requesterRole: 'Employee',
  requiredApproverRole: 'HRManager',
  originalRecordExists: false,
  requiresRevalidation: false,
  createdAtUtc: '2026-12-03T08:00:00Z',
  updatedAtUtc: null,
  rowVersion: token,
};

function build(changes: Partial<CorrectionDraft> = {}) {
  return buildCorrectionRequest(
    { ...draft, ...changes },
    '2026-01-01',
    null,
    'employee-1',
    now,
  );
}

describe('Attendance correction validation', () => {
  it('restricts Employee to Own scope', () => {
    expect(allowedCorrectionScopes('Employee'))
      .toEqual(['Own']);
  });

  it('permits HR Own and Inbox scopes', () => {
    expect(allowedCorrectionScopes('HRManager'))
      .toEqual(['Own', 'Inbox']);
  });

  it('restricts CEO to Inbox scope', () => {
    expect(allowedCorrectionScopes('CEO'))
      .toEqual(['Inbox']);
  });

  it('denies Candidate access', () => {
    expect(allowedCorrectionScopes('Candidate'))
      .toEqual([]);

    expect(canSubmitCorrection('Candidate')).toBe(false);
  });

  it('permits submission only for Employee and HR', () => {
    expect(canSubmitCorrection('Employee')).toBe(true);
    expect(canSubmitCorrection('HRManager')).toBe(true);
    expect(canSubmitCorrection('CEO')).toBe(false);
  });

  it('permits independent HR review', () => {
    expect(canDecideCorrection(
      'HRManager', 'Inbox', summary, 'employee-2',
    )).toBe(true);
  });

  it('blocks self approval', () => {
    expect(canDecideCorrection(
      'HRManager', 'Inbox', summary, 'employee-1',
    )).toBe(false);
  });

  it('blocks decisions in Own scope', () => {
    expect(canDecideCorrection(
      'HRManager', 'Own', summary, 'employee-2',
    )).toBe(false);
  });

  it('requires CEO for HR requests', () => {
    const request: CorrectionSummary = {
      ...summary,
      requesterRole: 'HRManager',
      requiredApproverRole: 'CEO',
    };

    expect(canDecideCorrection(
      'HRManager', 'Inbox', request, 'employee-2',
    )).toBe(false);

    expect(canDecideCorrection(
      'CEO', 'Inbox', request, null,
    )).toBe(true);
  });

  it('blocks completed decisions', () => {
    expect(canDecideCorrection(
      'HRManager',
      'Inbox',
      { ...summary, status: 'Approved' },
      'employee-2',
    )).toBe(false);
  });

  it('converts Colombo time into UTC', () => {
    expect(colomboTimeToIso('2026-12-02', '09:00'))
      .toBe('2026-12-02T03:30:00.000Z');
  });

  it('rejects invalid calendar dates', () => {
    expect(() => colomboTimeToIso(
      '2026-02-30', '09:00',
    )).toThrow();
  });

  it('rejects invalid time', () => {
    expect(() => colomboTimeToIso(
      '2026-12-02', '25:00',
    )).toThrow();
  });

  it('creates a missing-record proposal without version', () => {
    const request = build();

    expect(request.attendanceId).toBeNull();
    expect(request.originalAttendanceRowVersion).toBeNull();
    expect(request.proposedClockInAt)
      .toBe('2026-12-02T03:30:00.000Z');
  });

  it('allows an optional proposed clock-out', () => {
    expect(build({ clockOut: '' }).proposedClockOutAt)
      .toBeNull();
  });

  it('rejects future business dates', () => {
    expect(() => build({
      businessDate: '2026-12-04',
    })).toThrow();
  });

  it('rejects future times on the current date', () => {
    expect(() => build({
      businessDate: '2026-12-03',
      clockIn: '23:00',
      clockOut: '',
    })).toThrow();
  });

  it('rejects dates before joining', () => {
    expect(() => build({
      businessDate: '2025-12-31',
    })).toThrow();
  });

  it('rejects reversed clock times', () => {
    expect(() => build({
      clockOut: '08:00',
    })).toThrow();
  });

  it('requires a non-empty reason', () => {
    expect(() => build({ reason: '   ' })).toThrow();
  });

  it('rejects reasons exceeding 1000 characters', () => {
    expect(() => build({
      reason: 'a'.repeat(1001),
    })).toThrow();
  });

  it('preserves the original record version', () => {
    const original = {
      id: 'attendance-1',
      employeeId: 'employee-1',
      businessDate: draft.businessDate,
      rowVersion: token,
    } as AttendanceSessionResponse;

    const request = buildCorrectionRequest(
      draft,
      '2026-01-01',
      original,
      'employee-1',
      now,
    );

    expect(request.attendanceId).toBe('attendance-1');
    expect(request.originalAttendanceRowVersion).toBe(token);
  });

  it('rejects another employee original record', () => {
    const original = {
      id: 'attendance-1',
      employeeId: 'employee-2',
      businessDate: draft.businessDate,
      rowVersion: token,
    } as AttendanceSessionResponse;

    expect(() => buildCorrectionRequest(
      draft,
      '2026-01-01',
      original,
      'employee-1',
      now,
    )).toThrow();
  });

  it('validates canonical row versions', () => {
    expect(validRowVersion(token)).toBe(true);
    expect(validRowVersion('invalid')).toBe(false);
    expect(validRowVersion('AAAAAAAAAAF=')).toBe(false);
  });

  it('requires a rejection comment', () => {
    expect(() => validateDecision(
      'Rejected', ' ', token,
    )).toThrow();
  });

  it('allows approval without a comment', () => {
    expect(validateDecision(
      'Approved', '', token,
    )).toBeNull();
  });

  it('trims decision comments', () => {
    expect(validateDecision(
      'Rejected', ' Invalid time ', token,
    )).toBe('Invalid time');
  });

  it('rejects invalid decision row versions', () => {
    expect(() => validateDecision(
      'Approved', '', 'invalid',
    )).toThrow();
  });
});
