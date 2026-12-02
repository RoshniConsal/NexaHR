import { describe, expect, it } from 'vitest';

import type {
  LegalHoldResponse,
} from '../../models/privacy.models';

import {
  isLegalHoldScope,
  isLegalHoldReason,
  isLegalHoldRowVersion,
  sameIdentifier,
  createLegalHoldRequest,
  isLegalHoldResponse,
  updateLegalHoldRequest,
  releaseLegalHoldRequest,
  matchesCreatedHold,
  matchesUpdatedHold,
  matchesReleasedHold,
} from './legal-hold-validation';

const SUBJECT = '11111111-1111-4111-8111-111111111111';
const HOLD = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';

const VERSION = 'AAAAAAAAAAE=';
const NEXT_VERSION = 'AAAAAAAAAAI=';

const CREATED = '2026-12-01T10:00:00Z';
const UPDATED = '2026-12-02T10:00:00Z';

function active(
  changes: Partial<LegalHoldResponse> = {},
): LegalHoldResponse {
  return {
    legalHoldId: HOLD,
    subjectId: SUBJECT,
    scope: 'All',
    isActive: true,
    createdAtUtc: CREATED,
    updatedAtUtc: null,
    releasedAtUtc: null,
    rowVersion: VERSION,
    ...changes,
  };
}

describe('Legal hold validation', () => {
  it.each([
    'All', 'Candidate', 'Employment', 'Audit',
  ])('accepts scope %s', scope => {
    expect(isLegalHoldScope(scope)).toBe(true);
  });

  it.each([
    '', 'all', 'Payroll', null, undefined, 1,
  ])('rejects invalid scope %s', scope => {
    expect(isLegalHoldScope(scope)).toBe(false);
  });

  it.each([
    'abc', ' abc ', 'a'.repeat(1000),
  ])('accepts a valid reason', reason => {
    expect(isLegalHoldReason(reason)).toBe(true);
  });

  it.each([
    '', 'ab', '   ', 'a'.repeat(1001), null, 123,
  ])('rejects an invalid reason', reason => {
    expect(isLegalHoldReason(reason)).toBe(false);
  });

  it.each([
    VERSION, NEXT_VERSION,
  ])('accepts canonical row version %s', version => {
    expect(isLegalHoldRowVersion(version)).toBe(true);
  });

  it.each([
    '', 'AAAA', 'AAAAAAAAAAA',
    'AAAAAAAAAAE==', 'AAAAAAAAAAF=',
    'AAAAAAAAAAE= ', null, 123,
  ])('rejects invalid row version %s', version => {
    expect(isLegalHoldRowVersion(version)).toBe(false);
  });

  it('compares valid subject identifiers', () => {
    expect(sameIdentifier(SUBJECT, SUBJECT)).toBe(true);
    expect(sameIdentifier(SUBJECT, OTHER)).toBe(false);
    expect(sameIdentifier('invalid', 'invalid')).toBe(false);
  });

  it('compares UUIDs without case sensitivity', () => {
    const id = 'abcdefab-1234-4123-8123-abcdefabcdef';

    expect(sameIdentifier(id, id.toUpperCase()))
      .toBe(true);
  });

  it('creates a request without an invented version', () => {
    expect(createLegalHoldRequest(
      SUBJECT, 'All', ' Authorized reason ', true,
    )).toEqual({
      scope: 'All',
      reason: 'Authorized reason',
      rowVersion: null,
    });
  });

  it('requires explicit placement confirmation', () => {
    expect(createLegalHoldRequest(
      SUBJECT, 'All', 'Authorized reason', false,
    )).toBeNull();
  });

  it('rejects an invalid subject identifier', () => {
    expect(createLegalHoldRequest(
      'invalid', 'All', 'Authorized reason', true,
    )).toBeNull();
  });

  it('rejects the zero UUID', () => {
    expect(createLegalHoldRequest(
      '00000000-0000-0000-0000-000000000000',
      'All', 'Authorized reason', true,
    )).toBeNull();
  });

  it('accepts verified active evidence', () => {
    expect(isLegalHoldResponse(
      active(), SUBJECT, true,
    )).toBe(true);
  });

  it('rejects another subject', () => {
    expect(isLegalHoldResponse(
      active(), OTHER, true,
    )).toBe(false);
  });

  it('rejects missing version evidence', () => {
    expect(isLegalHoldResponse(
      active({ rowVersion: null }), SUBJECT, true,
    )).toBe(false);
  });

  it('rejects contradictory active evidence', () => {
    expect(isLegalHoldResponse(
      active({ releasedAtUtc: UPDATED }),
      SUBJECT, true,
    )).toBe(false);
  });

  it('rejects invalid timestamps', () => {
    expect(isLegalHoldResponse(
      active({ createdAtUtc: 'invalid' }),
      SUBJECT, true,
    )).toBe(false);
  });

  it('rejects an update before creation', () => {
    expect(isLegalHoldResponse(
      active({ updatedAtUtc: '2025-01-01T00:00:00Z' }),
      SUBJECT, true,
    )).toBe(false);
  });

  it('uses the verified version for updates', () => {
    expect(updateLegalHoldRequest(
      active(), SUBJECT, 'Audit', 'Updated reason', true,
    )).toEqual({
      scope: 'Audit',
      reason: 'Updated reason',
      rowVersion: VERSION,
    });
  });

  it('rejects an update for another subject', () => {
    expect(updateLegalHoldRequest(
      active(), OTHER, 'Audit', 'Updated reason', true,
    )).toBeNull();
  });

  it('requires update confirmation', () => {
    expect(updateLegalHoldRequest(
      active(), SUBJECT, 'Audit', 'Updated reason', false,
    )).toBeNull();
  });

  it('uses the verified version for release', () => {
    expect(releaseLegalHoldRequest(
      active(), SUBJECT, ' Release reason ', true,
    )).toEqual({
      reason: 'Release reason',
      rowVersion: VERSION,
    });
  });

  it('requires release confirmation', () => {
    expect(releaseLegalHoldRequest(
      active(), SUBJECT, 'Release reason', false,
    )).toBeNull();
  });

  it('rejects release of inactive evidence', () => {
    expect(releaseLegalHoldRequest(
      active({
        isActive: false,
        releasedAtUtc: UPDATED,
      }),
      SUBJECT, 'Release reason', true,
    )).toBeNull();
  });

  it('verifies the created hold scope', () => {
    const request = {
      scope: 'All' as const,
      reason: 'Authorized reason',
      rowVersion: null,
    };

    expect(matchesCreatedHold(
      active(), SUBJECT, request,
    )).toBe(true);

    expect(matchesCreatedHold(
      active({ scope: 'Audit' }), SUBJECT, request,
    )).toBe(false);
  });

  it('verifies an updated hold and changed version', () => {
    const request = {
      scope: 'Audit' as const,
      reason: 'Updated reason',
      rowVersion: VERSION,
    };

    const updated = active({
      scope: 'Audit',
      rowVersion: NEXT_VERSION,
      updatedAtUtc: UPDATED,
    });

    expect(matchesUpdatedHold(
      active(), updated, request,
    )).toBe(true);

    expect(matchesUpdatedHold(
      active(),
      { ...updated, rowVersion: VERSION },
      request,
    )).toBe(false);

    expect(matchesUpdatedHold(
      active(),
      { ...updated, legalHoldId: OTHER },
      request,
    )).toBe(false);
  });

  it('verifies release evidence', () => {
    const request = {
      reason: 'Release reason',
      rowVersion: VERSION,
    };

    const released = active({
      isActive: false,
      releasedAtUtc: UPDATED,
      updatedAtUtc: UPDATED,
      rowVersion: NEXT_VERSION,
    });

    expect(matchesReleasedHold(
      active(), released, request,
    )).toBe(true);

    expect(matchesReleasedHold(
      active(),
      { ...released, isActive: true },
      request,
    )).toBe(false);

    expect(matchesReleasedHold(
      active(),
      { ...released, subjectId: OTHER },
      request,
    )).toBe(false);

    expect(matchesReleasedHold(
      active(),
      { ...released, rowVersion: VERSION },
      request,
    )).toBe(false);
  });
});
