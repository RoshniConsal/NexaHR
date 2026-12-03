import { describe, expect, it } from 'vitest';

import { validateCatalogue } from './skill-catalogue.validation';

const reason = 'Reviewed normalized skills';
const skill = { canonicalName: 'SQL', synonyms: [] };

describe('Catalogue publication validation', () => {
  it('normalizes names, trims reason, and removes self aliases and same-skill duplicates', () => {
    const result = validateCatalogue(0, '   Reviewed entries   ', [
      { canonicalName: ' Ｃ＃ ', synonyms: ['C Sharp', 'c sharp', 'Ｃ＃'] },
    ]);
    expect(result).toEqual({
      errors: [],
      request: {
        expectedVersion: 0,
        reviewReason: 'Reviewed entries',
        entries: [{ canonicalName: 'C#', synonyms: ['C Sharp'] }],
      },
    });
  });

  it.each([
    [skill, { canonicalName: 'ＳＱＬ', synonyms: [] }],
    [
      { ...skill, synonyms: ['JS'] },
      { canonicalName: 'JavaScript', synonyms: ['ＪＳ'] },
    ],
    [
      { ...skill, synonyms: ['JavaScript'] },
      { canonicalName: 'JavaScript', synonyms: [] },
    ],
  ])('rejects duplicate names and ambiguous aliases', (...entries) => {
    expect(validateCatalogue(0, reason, entries).request).toBeNull();
  });

  it.each([-1, 1.5, Number.NaN])('rejects an invalid loaded version %s', (version) => {
    expect(validateCatalogue(version, reason, [skill]).request).toBeNull();
  });

  it.each([' a ', 'a'.repeat(1001), 'Reviewed\tentry'])(
    'rejects the raw or trimmed invalid reason',
    (value) => {
      expect(validateCatalogue(0, value, [skill]).request).toBeNull();
    },
  );

  it('rejects blank names, long names, raw synonym overruns and empty catalogues', () => {
    for (const entries of [
      [],
      [{ canonicalName: '  ', synonyms: [] }],
      [{ canonicalName: 'a'.repeat(101), synonyms: [] }],
      [{ ...skill, synonyms: Array(51).fill('duplicate') }],
      [{ ...skill, synonyms: [''] }],
    ]) {
      expect(validateCatalogue(0, reason, entries).request).toBeNull();
    }
  });

  it('checks both catalogue and HTTP byte limits', () => {
    const entries = Array.from({ length: 500 }, (_, index) => ({
      canonicalName: `Skill ${index}`,
      synonyms: Array.from({ length: 10 }, (_, alias) => `${index}-${alias}-${'é'.repeat(73)}`),
    }));
    const result = validateCatalogue(0, reason, entries);
    expect(result.errors.join(' ')).toContain('262,144');
    expect(result.errors.join(' ')).toContain('524,288');
    expect(result.request).toBeNull();
  });
});
