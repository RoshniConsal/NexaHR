import type {
  CvDuplicateResolutionValues,
  CvEducationValue,
  CvExperienceValue,
  CvStructuredValues,
} from './cv-review.models';

export interface CvDraftFields {
  readonly values: CvStructuredValues;
  readonly duplicateResolution: CvDuplicateResolutionValues;
}

export type CvDraftErrors = Readonly<Record<string, string>>;

export const CV_DRAFT_LIMITS = {
  fullName: 200,
  email: 254,
  phoneNumber: 32,
  skills: 100,
  skill: 100,
  education: 30,
  experience: 50,
  recordText: 250,
  description: 2000,
  reason: 1000,
  minYear: 1900,
  jsonBytes: 256 * 1024,
} as const;

export const EMPTY_EDUCATION: CvEducationValue = {
  institution: null,
  qualification: null,
  fieldOfStudy: null,
  startYear: null,
  endYear: null,
  isOngoing: null,
};

export const EMPTY_EXPERIENCE: CvExperienceValue = {
  employer: null,
  jobTitle: null,
  startYear: null,
  startMonth: null,
  endYear: null,
  endMonth: null,
  isCurrent: null,
  description: null,
};

export const EMPTY_DRAFT: CvDraftFields = {
  values: {
    schemaVersion: 1,
    fullName: null,
    email: null,
    phoneNumber: null,
    skills: [],
    education: [],
    experience: [],
  },
  duplicateResolution: {
    emailResolution: null,
    phoneResolution: null,
    emailReason: null,
    phoneReason: null,
  },
};

const dotNetWhitespace = /^[\u0009-\u000d\u0085\p{Z}]+|[\u0009-\u000d\u0085\p{Z}]+$/gu;

function textError(value: string | null, max: number, multiline = false): string | undefined {
  if (value === null) return;
  const trimmed = value.replace(dotNetWhitespace, '');
  if (!trimmed) return 'Enter a value or leave the field empty.';
  if (value.length > max) return `Use at most ${max} characters.`;
  if (trimmed !== value) return 'Remove leading or trailing whitespace.';
  if (/[\ud800-\udfff]/u.test(value)) return 'Remove invalid Unicode characters.';
  if (/\p{Cc}/u.test(multiline ? value.replace(/[\r\n\t]/g, '') : value)) {
    return 'Remove control characters.';
  }
  return undefined;
}

function hasEmailShape(value: string): boolean {
  if (/[\u0009-\u000d\u0085\p{Z}\p{Cc}]/u.test(value) || value.normalize('NFC') !== value)
    return false;

  const literalSeparator = value.endsWith(']') ? value.lastIndexOf('@[') : -1;
  const separator = literalSeparator >= 0 ? literalSeparator : value.lastIndexOf('@');
  const local = value.slice(0, separator);
  const host = value.slice(separator + 1);
  const dotAtom = (part: string) =>
    /^[a-z0-9!#$%&'*+\-/=?^_`{|}~.\u0080-\uffff]+$/i.test(part) &&
    !part.startsWith('.') &&
    !part.includes('..');
  const quoted = /^"(?:[^"\\]|\\.)*"$/u.test(local);
  const literal = /^\[(?:[!-Z^-~]|\\[!-~])*\]$/.test(host);
  return (
    separator > 0 &&
    (quoted || dotAtom(local)) &&
    (literal || dotAtom(host)) &&
    host.includes('.') &&
    !host.startsWith('.') &&
    !host.endsWith('.') &&
    !host.includes('..')
  );
}

function exceedsJsonLimit(value: unknown): boolean {
  const json = JSON.stringify(value);
  if (new TextEncoder().encode(json).length > CV_DRAFT_LIMITS.jsonBytes) return true;

  // The persistence serializer escapes non-ASCII UTF-16 units and HTML-sensitive ASCII.
  let storedBytes = json.length;
  for (const [token] of json.matchAll(/\\(?:["\\]|u[0-9a-f]{4}|[bfnrt])|[^\x20-\x7e]|[&'+<>`]/gi)) {
    if (token === '\\"') storedBytes += 4;
    else if (token.length === 1) storedBytes += 5;
  }
  return storedBytes > CV_DRAFT_LIMITS.jsonBytes;
}

function isValidPhone(value: string): boolean {
  if (!/^[+(0-9]/.test(value) || !/[)0-9]$/.test(value)) return false;
  if (!/^[+0-9() -]+$/.test(value) || value.indexOf('+', 1) !== -1) return false;
  if (/[ +(\-][ -]|[ -][ )-]/.test(value)) return false;
  const ungrouped = value.replace(/\([0-9]+(?:[ -][0-9]+)*\)/g, '');
  if (/[()]/.test(ungrouped)) return false;

  let digits = value.replace(/[^0-9]/g, '');
  if (value.startsWith('+')) {
    if (!/^\+[1-9]/.test(value)) return false;
  } else if (digits.startsWith('00')) {
    if (!value.startsWith('00')) return false;
    digits = digits.slice(2);
    if (!/^[1-9]/.test(digits)) return false;
  }
  if (digits.length === 10 && digits.startsWith('0')) digits = `94${digits.slice(1)}`;
  return digits.length >= 7 && digits.length <= 15;
}

function ordinalUpper(value: string): string {
  return [...value]
    .map((character) => {
      const upper = character.toUpperCase();
      return [...upper].length === 1 ? upper : character;
    })
    .join('');
}

export function validateCvDraft(
  { values, duplicateResolution }: CvDraftFields,
  previous?: CvDraftFields,
  currentYear = new Date().getUTCFullYear(),
): CvDraftErrors {
  const errors: Record<string, string> = {};
  const limits = CV_DRAFT_LIMITS;
  const text = (field: string, value: string | null, max: number, multiline = false) => {
    const error = textError(value, max, multiline);
    if (error) errors[field] = error;
  };
  const year = (field: string, value: number | null) => {
    if (
      value !== null &&
      (!Number.isInteger(value) || value < limits.minYear || value > currentYear)
    ) {
      errors[field] = `Enter a year from ${limits.minYear} to ${currentYear}.`;
    }
  };
  const month = (field: string, value: number | null, relatedYear: number | null) => {
    if (value === null) return;
    if (!Number.isInteger(value) || value < 1 || value > 12) {
      errors[field] = 'Enter a month from 1 to 12.';
    } else if (relatedYear === null) {
      errors[field] = 'Enter the corresponding year or clear the month.';
    }
  };

  text('fullName', values.fullName, limits.fullName);
  text('email', values.email, limits.email);
  text('phoneNumber', values.phoneNumber, limits.phoneNumber);
  if (values.email !== null && !errors['email'] && !hasEmailShape(values.email)) {
    errors['email'] = 'Enter a valid email address.';
  }
  if (values.phoneNumber !== null && !errors['phoneNumber'] && !isValidPhone(values.phoneNumber)) {
    errors['phoneNumber'] = 'Enter a valid phone number.';
  }

  if (values.skills.length > limits.skills)
    errors['skills'] = `Use at most ${limits.skills} skills.`;
  const skills = new Set<string>();
  values.skills.forEach((skill, index) => {
    const field = `skills[${index}]`;
    text(field, skill, limits.skill);
    const key = ordinalUpper(skill);
    if (!errors[field] && skills.has(key)) errors[field] = 'Each skill must be unique.';
    skills.add(key);
  });

  if (values.education.length > limits.education) {
    errors['education'] = `Use at most ${limits.education} education entries.`;
  }
  values.education.forEach((item, index) => {
    const field = `education[${index}]`;
    text(`${field}.institution`, item.institution, limits.recordText);
    text(`${field}.qualification`, item.qualification, limits.recordText);
    text(`${field}.fieldOfStudy`, item.fieldOfStudy, limits.recordText);
    year(`${field}.startYear`, item.startYear);
    year(`${field}.endYear`, item.endYear);
    if (item.endYear !== null) {
      if (item.isOngoing) errors[`${field}.endYear`] = 'Clear the end year for ongoing education.';
      else if (item.startYear !== null && item.endYear < item.startYear) {
        errors[`${field}.endYear`] = 'The end year must be on or after the start year.';
      }
    }
  });

  if (values.experience.length > limits.experience) {
    errors['experience'] = `Use at most ${limits.experience} experience entries.`;
  }
  values.experience.forEach((item, index) => {
    const field = `experience[${index}]`;
    text(`${field}.employer`, item.employer, limits.recordText);
    text(`${field}.jobTitle`, item.jobTitle, limits.recordText);
    text(`${field}.description`, item.description, limits.description, true);
    year(`${field}.startYear`, item.startYear);
    year(`${field}.endYear`, item.endYear);
    month(`${field}.startMonth`, item.startMonth, item.startYear);
    month(`${field}.endMonth`, item.endMonth, item.endYear);
    if (item.isCurrent && (item.endYear !== null || item.endMonth !== null)) {
      errors[`${field}.endYear`] = 'Clear the end date for current employment.';
    } else if (
      item.startYear !== null &&
      item.endYear !== null &&
      (item.endYear < item.startYear ||
        (item.endYear === item.startYear &&
          item.endMonth !== null &&
          item.startMonth !== null &&
          item.endMonth < item.startMonth))
    ) {
      errors[`${field}.endYear`] = 'The end date must be on or after the start date.';
    }
  });

  for (const contact of ['email', 'phone'] as const) {
    const resolution = duplicateResolution[`${contact}Resolution`];
    const reason = duplicateResolution[`${contact}Reason`];
    const field = `duplicateResolution.${contact}Reason`;
    const contactField = contact === 'email' ? 'email' : 'phoneNumber';
    if (resolution === 'Acknowledged') {
      text(field, reason, limits.reason);
      if (reason === null) errors[field] = 'Explain why you are acknowledging this duplicate.';
      else if (
        previous &&
        previous.values[contactField] !== values[contactField] &&
        previous.duplicateResolution[`${contact}Resolution`] === 'Acknowledged' &&
        previous.duplicateResolution[`${contact}Reason`] === reason
      ) {
        errors[field] = 'Enter a new acknowledgement reason for the changed contact.';
      }
    } else if (reason !== null) {
      errors[field] = 'A reason is accepted only for an acknowledged duplicate.';
    }
  }

  if ([values, duplicateResolution].some(exceedsJsonLimit)) {
    errors['values'] = 'The draft is too large. Shorten or remove some entries.';
  }
  return errors;
}

export function isCvDuplicateResolution(value: unknown): value is CvDuplicateResolutionValues {
  if (typeof value !== 'object' || value === null) return false;
  const { emailResolution, phoneResolution, emailReason, phoneReason } =
    value as Partial<CvDuplicateResolutionValues>;
  return (
    [emailResolution, phoneResolution].every(
      (decision) => decision === null || decision === 'NoDuplicate' || decision === 'Acknowledged',
    ) && [emailReason, phoneReason].every((reason) => reason === null || typeof reason === 'string')
  );
}

const SERVER_FIELD =
  /^(values|schemaVersion|fullName|email|phoneNumber|skills(?:\[\d+\])?|education(?:\[\d+\](?:\.(?:institution|qualification|fieldOfStudy|startYear|endYear|isOngoing))?)?|experience(?:\[\d+\](?:\.(?:employer|jobTitle|startYear|startMonth|endYear|endMonth|isCurrent|description))?)?|duplicateResolution(?:\.(?:email|phone)(?:Resolution|Reason))?)$/;

export function safeDraftErrors(body: unknown): CvDraftErrors {
  if (
    typeof body !== 'object' ||
    body === null ||
    !('errors' in body) ||
    !Array.isArray(body.errors)
  )
    return {};
  const errors: Record<string, string> = {};
  for (const issue of body.errors as unknown[]) {
    if (
      typeof issue !== 'object' ||
      issue === null ||
      !('field' in issue) ||
      typeof issue.field !== 'string' ||
      !SERVER_FIELD.test(issue.field)
    )
      continue;
    errors[issue.field] = 'The server rejected this value. Check the field and try again.';
  }
  return errors;
}
