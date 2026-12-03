import { describe, expect, it } from 'vitest';

import {
  EMPTY_DRAFT,
  EMPTY_EDUCATION,
  EMPTY_EXPERIENCE,
  validateCvDraft,
} from './cv-review-draft.validation';
import type { CvStructuredValues } from './cv-review.models';

function validate(values: Partial<CvStructuredValues>) {
  return validateCvDraft(
    { ...EMPTY_DRAFT, values: { ...EMPTY_DRAFT.values, ...values } },
    undefined,
    2026,
  );
}

describe('CV draft validation', () => {
  it('accepts unknown contacts, partial dates, nullable booleans and multiline descriptions', () => {
    expect(validate({})).toEqual({});
    expect(
      validate({
        education: [{ ...EMPTY_EDUCATION, startYear: 1900 }],
        experience: [
          {
            ...EMPTY_EXPERIENCE,
            endYear: 2026,
            description: 'First line\nSecond line\twith details',
          },
        ],
      }),
    ).toEqual({});
  });

  it('checks optional text, Unicode and individual length limits', () => {
    expect(
      validate({
        fullName: 'A'.repeat(201),
        email: ' ',
        phoneNumber: ' +94771234567',
        education: [{ ...EMPTY_EDUCATION, qualification: 'x'.repeat(251), institution: '\ud800' }],
        experience: [
          { ...EMPTY_EXPERIENCE, jobTitle: 'private\u0000control', description: 'x'.repeat(2001) },
        ],
      }),
    ).toEqual({
      fullName: 'Use at most 200 characters.',
      email: 'Enter a value or leave the field empty.',
      phoneNumber: 'Remove leading or trailing whitespace.',
      'education[0].qualification': 'Use at most 250 characters.',
      'education[0].institution': 'Remove invalid Unicode characters.',
      'experience[0].jobTitle': 'Remove control characters.',
      'experience[0].description': 'Use at most 2000 characters.',
    });
  });

  it.each([
    'name@example.test',
    '"name@team"@example.test',
    'user@éxample.test',
    'user@[192.0.2.1]',
  ])('allows %s mailbox syntax', (email) => {
    expect(validate({ email })).toEqual({});
  });

  it.each([
    'Name <user@example.test>',
    'name@localhost',
    'a..b@example.test',
    'name@example..test',
    'name@example.test:',
  ])('rejects invalid mailbox %s', (email) => {
    expect(validate({ email })['email']).toBeDefined();
  });

  it.each(['+94 77 123 4567', '0771234567', '(077) 123-4567', '0094 77 123 4567'])(
    'allows backend phone format %s',
    (phoneNumber) => {
      expect(validate({ phoneNumber })).toEqual({});
    },
  );

  it.each([
    '+0771234567',
    '+94- 771234567',
    '((077))1234567',
    '077123',
    '00094771234567',
    '(07 )71234567',
  ])('rejects invalid phone %s', (phoneNumber) => {
    expect(validate({ phoneNumber })['phoneNumber']).toBeDefined();
  });

  it('rejects blank or duplicate skills and excessive collection lengths', () => {
    const errors = validate({
      skills: [
        'SQL',
        'sql',
        '',
        'x'.repeat(101),
        ...Array.from({ length: 97 }, (_, i) => `Skill ${i}`),
      ],
      education: new Array(31).fill(EMPTY_EDUCATION),
      experience: new Array(51).fill(EMPTY_EXPERIENCE),
    });
    for (const field of [
      'skills',
      'skills[1]',
      'skills[2]',
      'skills[3]',
      'education',
      'experience',
    ]) {
      expect(errors[field]).toBeDefined();
    }
  });

  it('checks UTC year ranges, month dependencies, date ordering and current or ongoing periods', () => {
    const errors = validate({
      education: [
        { ...EMPTY_EDUCATION, startYear: 1899, endYear: 2027 },
        { ...EMPTY_EDUCATION, startYear: 2020, endYear: 2019 },
        { ...EMPTY_EDUCATION, endYear: 2020, isOngoing: true },
      ],
      experience: [
        { ...EMPTY_EXPERIENCE, startMonth: 1, endYear: 2020, endMonth: 13 },
        { ...EMPTY_EXPERIENCE, startYear: 2022, startMonth: 8, endYear: 2022, endMonth: 7 },
        { ...EMPTY_EXPERIENCE, endYear: 2022, isCurrent: true },
      ],
    });
    expect(Object.keys(errors)).toEqual([
      'education[0].startYear',
      'education[0].endYear',
      'education[1].endYear',
      'education[2].endYear',
      'experience[0].startMonth',
      'experience[0].endMonth',
      'experience[1].endYear',
      'experience[2].endYear',
    ]);
  });

  it('requires acknowledgement reasons, disallows unsolicited reasons and detects a stale acknowledgement', () => {
    const previous = {
      values: { ...EMPTY_DRAFT.values, email: 'before@example.test' },
      duplicateResolution: {
        ...EMPTY_DRAFT.duplicateResolution,
        emailResolution: 'Acknowledged' as const,
        emailReason: 'Same contact',
      },
    };
    expect(
      validateCvDraft(
        {
          values: { ...previous.values, email: 'after@example.test' },
          duplicateResolution: {
            ...previous.duplicateResolution,
            phoneReason: 'Unexpected reason',
          },
        },
        previous,
      ),
    ).toEqual({
      'duplicateResolution.emailReason':
        'Enter a new acknowledgement reason for the changed contact.',
      'duplicateResolution.phoneReason': 'A reason is accepted only for an acknowledged duplicate.',
    });
    expect(
      validateCvDraft({
        ...previous,
        duplicateResolution: { ...previous.duplicateResolution, emailReason: 'x'.repeat(1001) },
      })['duplicateResolution.emailReason'],
    ).toBe('Use at most 1000 characters.');
  });

  it('checks the persisted JSON byte limit with escaped Unicode', () => {
    const experience = Array.from({ length: 30 }, () => ({
      ...EMPTY_EXPERIENCE,
      description: 'é'.repeat(2000),
    }));
    expect(validate({ experience })['values']).toBeDefined();
    expect(validate({ experience: experience.slice(0, 10) })).toEqual({});
  });
});
