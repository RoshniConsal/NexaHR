import { describe, expect, it } from 'vitest';

import {
  allowedHrTargets,
  requiresTransitionReason,
  requiresConfirmedReview,
  validTransitionReason,
  validApplicationRowVersion,
} from './hr-stage-transition.rules';

describe('HR stage transition rules', () => {
  it.each([
    ['Applied', ['UnderReview']],
    ['UnderReview', ['Shortlisted', 'Rejected']],
    ['Shortlisted', ['UnderReview', 'Rejected']],
    ['OfferSent', ['UnderReview']],
    ['OfferDeclined', ['UnderReview']],
    ['Interview', []],
    ['OfferAccepted', []],
    ['Hired', []],
    ['Rejected', []],
    ['Withdrawn', []],
    ['Unknown', []],
    ['', []],
  ] as const)('returns exact targets for %s', (stage, targets) => {
    expect(allowedHrTargets(stage)).toEqual(targets);
  });

  it('requires rejection reason from UnderReview', () => {
    expect(requiresTransitionReason('UnderReview', 'Rejected')).toBe(true);
  });

  it('requires rejection reason from Shortlisted', () => {
    expect(requiresTransitionReason('Shortlisted', 'Rejected')).toBe(true);
  });

  it('requires offer return reason', () => {
    expect(requiresTransitionReason('OfferSent', 'UnderReview')).toBe(true);
    expect(requiresTransitionReason('OfferDeclined', 'UnderReview')).toBe(true);
  });

  it('allows optional ordinary review reason', () => {
    expect(requiresTransitionReason('Applied', 'UnderReview')).toBe(false);
  });

  it('requires confirmed CV before initial review', () => {
    expect(requiresConfirmedReview('Applied', 'UnderReview')).toBe(true);
  });

  it('requires confirmed CV before shortlisting', () => {
    expect(requiresConfirmedReview('UnderReview', 'Shortlisted')).toBe(true);
  });

  it('does not require new confirmation for ordinary return', () => {
    expect(requiresConfirmedReview('Shortlisted', 'UnderReview')).toBe(false);
  });

  it('does not require confirmation for rejection', () => {
    expect(requiresConfirmedReview('UnderReview', 'Rejected')).toBe(false);
  });

  it('accepts empty optional reason', () => {
    expect(validTransitionReason('', false)).toBe(true);
  });

  it('rejects empty mandatory reason', () => {
    expect(validTransitionReason('', true)).toBe(false);
  });

  it('rejects whitespace-only mandatory reason', () => {
    expect(validTransitionReason('   ', true)).toBe(false);
  });

  it('accepts valid mandatory reason', () => {
    expect(validTransitionReason('Criteria not met', true)).toBe(true);
  });

  it('accepts exactly 2000 characters', () => {
    expect(validTransitionReason('a'.repeat(2000), true)).toBe(true);
  });

  it('rejects more than 2000 characters', () => {
    expect(validTransitionReason('a'.repeat(2001), false)).toBe(false);
  });

  it.each(['\n', '\r', '\t', '\u0000', '\u007f', '\u0085'])(
    'rejects embedded control characters',
    (character) => {
      expect(validTransitionReason(`a${character}b`, true)).toBe(false);
    },
  );

  it('accepts canonical eight-byte row version', () => {
    expect(validApplicationRowVersion('AAAAAAAAAAE=')).toBe(true);
  });

  it.each([null, undefined, '', 'invalid', 'AAAAAAAAAAAA', 'AAAAAAAAAAF=', '!!!!!!!!!!!!'])(
    'rejects invalid row version %s',
    (value) => {
      expect(validApplicationRowVersion(value)).toBe(false);
    },
  );
});
