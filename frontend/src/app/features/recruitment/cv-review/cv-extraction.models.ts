import type {
  CvEducationValue,
  CvExperienceValue,
  CvFieldEvidence,
  CvStructuredValues,
} from './cv-review.models';

export type CvExtractionStatus = 'Queued' | 'Processing' | 'ReadyForReview' | 'Failed';

export interface CvExtractionResponse {
  readonly id: string;
  readonly applicationId: string;
  readonly documentId: string;
  readonly version: number;
  readonly sourceSha256Hash: string;
  readonly parserVersion: string;
  readonly status: CvExtractionStatus;
  // Stored JSON can be null or use a different parser schema. Narrow with the guards below.
  readonly result: unknown;
  readonly evidence: unknown;
  readonly failureCode: string | null;
  readonly createdAtUtc: string;
  readonly startedAtUtc: string | null;
  readonly completedAtUtc: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isNullableInteger(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value));
}

function isNullableBoolean(value: unknown): value is boolean | null {
  return value === null || typeof value === 'boolean';
}

function isEducation(value: unknown): value is CvEducationValue {
  return (
    isRecord(value) &&
    isNullableString(value['institution']) &&
    isNullableString(value['qualification']) &&
    isNullableString(value['fieldOfStudy']) &&
    isNullableInteger(value['startYear']) &&
    isNullableInteger(value['endYear']) &&
    isNullableBoolean(value['isOngoing'])
  );
}

function isExperience(value: unknown): value is CvExperienceValue {
  return (
    isRecord(value) &&
    isNullableString(value['employer']) &&
    isNullableString(value['jobTitle']) &&
    isNullableInteger(value['startYear']) &&
    isNullableInteger(value['startMonth']) &&
    isNullableInteger(value['endYear']) &&
    isNullableInteger(value['endMonth']) &&
    isNullableBoolean(value['isCurrent']) &&
    isNullableString(value['description'])
  );
}

/** Narrows stored extraction JSON to the current structured values shape. */
export function isCvStructuredValues(value: unknown): value is CvStructuredValues {
  return (
    isRecord(value) &&
    value['schemaVersion'] === 1 &&
    isNullableString(value['fullName']) &&
    isNullableString(value['email']) &&
    isNullableString(value['phoneNumber']) &&
    Array.isArray(value['skills']) &&
    value['skills'].every((skill: unknown) => typeof skill === 'string') &&
    Array.isArray(value['education']) &&
    value['education'].every(isEducation) &&
    Array.isArray(value['experience']) &&
    value['experience'].every(isExperience)
  );
}

function isEvidenceReference(value: unknown): value is CvFieldEvidence {
  if (!isRecord(value)) {
    return false;
  }

  const { field, itemIndex, pageNumber, paragraphNumber } = value;
  return (
    typeof field === 'string' &&
    field.length > 0 &&
    isNullableInteger(itemIndex) &&
    (itemIndex === null || itemIndex >= 0) &&
    isNullableInteger(pageNumber) &&
    isNullableInteger(paragraphNumber) &&
    ((pageNumber === null && paragraphNumber !== null && paragraphNumber > 0) ||
      (paragraphNumber === null && pageNumber !== null && pageNumber > 0))
  );
}

/** Checks the shape and location of stored evidence references. */
export function isCvFieldEvidenceList(value: unknown): value is readonly CvFieldEvidence[] {
  return Array.isArray(value) && value.every(isEvidenceReference);
}
