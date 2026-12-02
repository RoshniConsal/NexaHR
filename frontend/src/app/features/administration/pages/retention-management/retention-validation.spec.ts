import { describe, expect, it } from 'vitest';

import type {
  ProcessingPolicyResponse,
  RetentionPreviewRequest,
  RetentionPreviewResponse,
  RetentionRunResponse,
} from '../../models/privacy.models';

import {
  isRetentionCategory,
  isPolicyVersion,
  isMaxRecords,
  canManageRetention,
  createPreviewRequest,
  expectedRetentionAction,
  isBlockedPreview,
  createAuthorizationRequest,
  isBlockedRun,
  matchesBlockedAuthorization,
  retentionBlockMessage,
} from './retention-validation';

const ID = '11111111-1111-4111-8111-111111111111';

const DATE = '2026-12-02T10:00:00Z';
const CUTOFF = '2025-12-02T10:00:00Z';

function policy(
  changes: Partial<ProcessingPolicyResponse> = {},
): ProcessingPolicyResponse {
  return {
    isConfigured: true,
    isRestricted: false,
    realDataProcessingEnabled: false,
    policyId: ID,
    version: 1,
    candidateRetentionDays: 365,
    employmentRetentionDays: 365,
    auditRetentionDays: 365,
    candidateRetentionAction: 'Delete',
    employmentRetentionAction: 'Anonymise',
    auditRetentionAction: 'Anonymise',
    processingPurpose: 'Test purpose',
    dataCategories: 'Test categories',
    providerName: 'Test provider',
    providerRetention: 'Test retention',
    providerTrainingAllowed: false,
    providerAccessPolicy: 'Test access policy',
    processingLocation: 'Test location',
    legalHoldPolicy: 'Test legal hold policy',
    approvalReference: 'Test approval',
    approvedByUserId: ID,
    approvedAtUtc: DATE,
    recordedByUserId: ID,
    createdAtUtc: DATE,
    ...changes,
  };
}

const REQUEST: RetentionPreviewRequest = {
  dataCategory: 'Candidate',
  policyVersion: 1,
  maxRecords: 100,
};

function preview(
  changes: Partial<RetentionPreviewResponse> = {},
): RetentionPreviewResponse {
  return {
    ...REQUEST,
    action: 'Delete',
    cutoffUtc: CUTOFF,
    eligibleCount: null,
    heldCount: null,
    canExecute: false,
    status: 'Blocked',
    blockReason: 'retention_integration_pending',
    ...changes,
  };
}

function run(
  changes: Partial<RetentionRunResponse> = {},
): RetentionRunResponse {
  return {
    ...REQUEST,
    runId: ID,
    action: 'Delete',
    status: 'Blocked',
    eligibleCount: null,
    processedCount: 0,
    heldCount: null,
    failedCount: 0,
    cutoffUtc: CUTOFF,
    createdAtUtc: DATE,
    startedAtUtc: null,
    completedAtUtc: DATE,
    resultCode: 'retention_integration_pending',
    ...changes,
  };
}

describe('Retention validation', () => {
  it.each([
    'Candidate', 'Employment', 'Audit',
  ])('accepts category %s', value => {
    expect(isRetentionCategory(value)).toBe(true);
  });

  it.each([
    '', 'candidate', 'All', 'Payroll', null, 1,
  ])('rejects invalid category %s', value => {
    expect(isRetentionCategory(value)).toBe(false);
  });

  it.each([
    1, 2, 2147483647,
  ])('accepts policy version %s', value => {
    expect(isPolicyVersion(value)).toBe(true);
  });

  it.each([
    0, -1, 1.5, 2147483648, '1', null, NaN,
  ])('rejects invalid policy version %s', value => {
    expect(isPolicyVersion(value)).toBe(false);
  });

  it.each([
    1, 100, 1000,
  ])('accepts batch size %s', value => {
    expect(isMaxRecords(value)).toBe(true);
  });

  it.each([
    0, -1, 1.5, 1001, '100', null, Infinity,
  ])('rejects invalid batch size %s', value => {
    expect(isMaxRecords(value)).toBe(false);
  });

  it('requires an authorized configured policy', () => {
    expect(canManageRetention(policy())).toBe(true);

    expect(canManageRetention(
      policy({ isRestricted: true }),
    )).toBe(false);

    expect(canManageRetention(
      policy({ isConfigured: false }),
    )).toBe(false);

    expect(canManageRetention(
      policy({ realDataProcessingEnabled: true }),
    )).toBe(false);

    expect(canManageRetention(null)).toBe(false);
  });

  it('uses the category-specific configured action', () => {
    expect(expectedRetentionAction(
      policy(), 'Candidate',
    )).toBe('Delete');

    expect(expectedRetentionAction(
      policy(), 'Employment',
    )).toBe('Anonymise');

    expect(expectedRetentionAction(
      policy(), 'Audit',
    )).toBe('Anonymise');
  });

  it('creates a version-bound preview request', () => {
    expect(createPreviewRequest(
      policy(), 'Candidate', 100,
    )).toEqual(REQUEST);
  });

  it('rejects invalid preview requests', () => {
    expect(createPreviewRequest(
      policy(), 'Candidate', 1001,
    )).toBeNull();

    expect(createPreviewRequest(
      policy(), 'All', 100,
    )).toBeNull();

    expect(createPreviewRequest(
      policy({ candidateRetentionAction: null }),
      'Candidate', 100,
    )).toBeNull();
  });

  it('accepts blocked preview evidence', () => {
    expect(isBlockedPreview(
      preview(), REQUEST, policy(),
    )).toBe(true);
  });

  it.each([
    { canExecute: true },
    { status: 'Completed' },
    { eligibleCount: 0 },
    { heldCount: 0 },
    { policyVersion: 2 },
    { maxRecords: 99 },
    { dataCategory: 'Audit' },
    { action: 'Anonymise' },
    { blockReason: 'unknown' },
    { cutoffUtc: 'invalid' },
  ] satisfies Partial<RetentionPreviewResponse>[])(
    'rejects contradictory preview evidence %j',
    changes => {
      expect(isBlockedPreview(
        preview(changes), REQUEST, policy(),
      )).toBe(false);
    },
  );

  it('requires explicit authorization', () => {
    expect(createAuthorizationRequest(
      policy(), REQUEST, preview(),
      'Authorized reason', false,
    )).toBeNull();
  });

  it('rejects an invalid authorization reason', () => {
    expect(createAuthorizationRequest(
      policy(), REQUEST, preview(), 'ab', true,
    )).toBeNull();

    expect(createAuthorizationRequest(
      policy(), REQUEST, preview(),
      'a'.repeat(1001), true,
    )).toBeNull();
  });

  it('creates a confirmed authorization request', () => {
    expect(createAuthorizationRequest(
      policy(), REQUEST, preview(),
      ' Authorized reason ', true,
    )).toEqual({
      ...REQUEST,
      authorizationReason: 'Authorized reason',
      confirmAuthorization: true,
    });
  });

  it('rejects authorization using an outdated policy', () => {
    expect(createAuthorizationRequest(
      policy({ version: 2 }),
      REQUEST, preview(), 'Authorized reason', true,
    )).toBeNull();
  });

  it('accepts blocked run evidence', () => {
    expect(isBlockedRun(run())).toBe(true);
  });

  it.each([
    { runId: 'invalid' },
    { status: 'Completed' },
    { status: 'Running' },
    { processedCount: 1 },
    { failedCount: 1 },
    { eligibleCount: 0 },
    { heldCount: 0 },
    { policyVersion: 0 },
    { maxRecords: 1001 },
    { resultCode: 'unknown' },
    { cutoffUtc: 'invalid' },
    { createdAtUtc: 'invalid' },
    { completedAtUtc: '2025-01-01T00:00:00Z' },
  ] satisfies Partial<RetentionRunResponse>[])(
    'rejects contradictory run evidence %j',
    changes => {
      expect(isBlockedRun(run(changes))).toBe(false);
    },
  );

  it('validates employment-specific block evidence', () => {
    expect(isBlockedRun(run({
      dataCategory: 'Employment',
      action: 'Anonymise',
      resultCode: 'employment_termination_evidence_required',
    }))).toBe(true);
  });

  it('validates audit-specific block evidence', () => {
    expect(isBlockedRun(run({
      dataCategory: 'Audit',
      action: 'Anonymise',
      resultCode: 'audit_retention_mapping_required',
    }))).toBe(true);
  });

  it('matches authorization to the original preview', () => {
    const request = {
      ...REQUEST,
      authorizationReason: 'Authorized reason',
      confirmAuthorization: true as const,
    };

    expect(matchesBlockedAuthorization(
      run(), request, preview(),
    )).toBe(true);

    expect(matchesBlockedAuthorization(
      run({ maxRecords: 99 }), request, preview(),
    )).toBe(false);

    expect(matchesBlockedAuthorization(
      run({ action: 'Anonymise' }), request, preview(),
    )).toBe(false);
  });

  it('provides safe category-specific messages', () => {
    expect(retentionBlockMessage(
      'retention_integration_pending',
    )).toContain('integration');

    expect(retentionBlockMessage(
      'employment_termination_evidence_required',
    )).toContain('Employment');

    expect(retentionBlockMessage(
      'audit_retention_mapping_required',
    )).toContain('Audit');

    expect(retentionBlockMessage(null))
      .toBe('Retention execution is unavailable.');
  });
});
