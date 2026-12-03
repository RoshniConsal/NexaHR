import { HttpErrorResponse } from '@angular/common/http';

import { hasId, sameId, isTimestamp } from '../cv-review/cv-review-lifecycle';
import type {
  CvMatchResponse,
  ExperienceAssessment,
  MatchCriterion,
  MatchEvidence,
  MatchResult,
  SkillCatalogueResponse,
  SkillCatalogueVersionSummary,
} from './matching.models';

const EMPTY_ID = '00000000-0000-0000-0000-000000000000';
export const INVALID_RESPONSE = new Error('Unexpected response from the recruitment service.');

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function array<T>(value: unknown, guard: (value: unknown) => value is T): value is readonly T[] {
  return Array.isArray(value) && value.every(guard);
}

const string = (value: unknown): value is string => typeof value === 'string';
const label = (value: unknown): value is string =>
  string(value) && /[^\u0009-\u000d\u0085\p{Z}]/u.test(value);
const hash = (value: unknown) => string(value) && /^[a-f0-9]{64}$/i.test(value);
const amount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;
const count = (value: unknown): value is number => amount(value) && Number.isSafeInteger(value);
const version = (value: unknown): value is number =>
  count(value) && value > 0 && value <= 2147483647;

function skillWeight(kind: unknown): number | null {
  if (kind === 'RequiredSkill') return 2;
  if (kind === 'PreferredSkill') return 1;
  return null;
}

function criterion(value: unknown): value is MatchCriterion {
  if (!record(value)) return false;
  const { id, kind, label: name, weight } = value;
  const expected = skillWeight(kind);
  return (
    hasId(id) &&
    label(name) &&
    (expected !== null
      ? weight === expected
      : (kind === 'InterviewCriterion' || kind === 'ReviewFlag') && amount(weight))
  );
}

function evidence(value: unknown): value is MatchEvidence {
  if (!record(value)) return false;
  const {
    criterionId,
    kind,
    label: name,
    weight,
    status,
    reviewedSkillIndex,
    reviewedSkill,
    awardedWeight,
  } = value;
  const expected = skillWeight(kind);
  return (
    hasId(criterionId) &&
    label(name) &&
    expected !== null &&
    weight === expected &&
    (status === 'Matched'
      ? count(reviewedSkillIndex) && label(reviewedSkill) && awardedWeight === weight
      : status === 'NotEvidenced' &&
        reviewedSkillIndex === null &&
        reviewedSkill === null &&
        awardedWeight === 0)
  );
}

function experience(value: unknown): value is ExperienceAssessment {
  if (!record(value) || !record(value['assessment'])) return false;
  const {
    requiredYears,
    evidencedMonths,
    evidencedYears,
    completeRecords,
    incompleteRecords,
    status,
    assessmentDate,
  } = value['assessment'];
  const flags = value['reviewFlags'];
  return (
    (requiredYears === null || amount(requiredYears)) &&
    count(evidencedMonths) &&
    amount(evidencedYears) &&
    count(completeRecords) &&
    count(incompleteRecords) &&
    (status === 'NotRequired' ||
      status === 'MinimumEvidenced' ||
      status === 'InsufficientEvidence' ||
      status === 'MinimumNotEvidenced') &&
    string(assessmentDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(assessmentDate) &&
    isTimestamp(assessmentDate) &&
    new Date(assessmentDate).toISOString().slice(0, 10) === assessmentDate &&
    Array.isArray(flags) &&
    flags.every(
      (flag: unknown) =>
        record(flag) &&
        hasId(flag['criterionId']) &&
        label(flag['label']) &&
        flag['status'] === 'RequiresHumanReview',
    )
  );
}

function matchSummary(value: unknown, applicationId?: string): value is CvMatchResponse {
  if (!record(value)) return false;
  const {
    id,
    documentId,
    vacancyRevisionId,
    cvReviewVersionId,
    skillCatalogueVersionId,
    ruleVersion,
    sourceSha256Hash,
    inputSha256Hash,
    matchedWeight,
    totalWeight,
    score,
    scoreStatus,
    isStale,
    staleReasons,
    createdAtUtc,
  } = value;
  return (
    hasId(id) &&
    hasId(value['applicationId']) &&
    (!applicationId || sameId(value['applicationId'], applicationId)) &&
    [documentId, vacancyRevisionId, cvReviewVersionId, skillCatalogueVersionId].every(hasId) &&
    version(value['version']) &&
    label(ruleVersion) &&
    hash(sourceSha256Hash) &&
    hash(inputSha256Hash) &&
    amount(matchedWeight) &&
    amount(totalWeight) &&
    matchedWeight <= totalWeight &&
    (scoreStatus === 'Scored'
      ? amount(score) && score <= 100 && totalWeight > 0
      : scoreStatus === 'NotScored' && score === null && totalWeight === 0) &&
    typeof isStale === 'boolean' &&
    array(staleReasons, string) &&
    isStale === staleReasons.length > 0 &&
    isTimestamp(createdAtUtc)
  );
}

export function matchHistory(value: unknown, applicationId: string): readonly CvMatchResponse[] {
  if (
    !Array.isArray(value) ||
    !value.every(
      (item: unknown, index) =>
        matchSummary(item, applicationId) &&
        item.criteria === null &&
        item.evidence === null &&
        item.experienceAssessment === null &&
        (index === 0 || value[index - 1].version > item.version),
    ) ||
    new Set(value.map((item) => item.id.toLowerCase())).size !== value.length
  )
    throw INVALID_RESPONSE;
  return value;
}

export function matchResult(value: unknown, id?: string, applicationId?: string): MatchResult {
  if (!matchSummary(value, applicationId) || (id && !sameId(value.id, id))) throw INVALID_RESPONSE;
  const { criteria, evidence: rows, experienceAssessment } = value;
  if (!array(criteria, criterion) || !array(rows, evidence) || !experience(experienceAssessment))
    throw INVALID_RESPONSE;
  const byId = new Map(criteria.map((item) => [item.id.toLowerCase(), item]));
  if (
    byId.size !== criteria.length ||
    new Set(rows.map((item) => item.criterionId.toLowerCase())).size !== rows.length ||
    new Set(experienceAssessment.reviewFlags.map((item) => item.criterionId.toLowerCase())).size !==
      experienceAssessment.reviewFlags.length ||
    criteria.filter((item) => skillWeight(item.kind) !== null).length !== rows.length ||
    criteria.filter((item) => item.kind === 'ReviewFlag').length !==
      experienceAssessment.reviewFlags.length ||
    rows.some((item) => {
      const source = byId.get(item.criterionId.toLowerCase());
      return (
        source?.kind !== item.kind || source.label !== item.label || source.weight !== item.weight
      );
    }) ||
    experienceAssessment.reviewFlags.some((item) => {
      const source = byId.get(item.criterionId.toLowerCase());
      return source?.kind !== 'ReviewFlag' || source.label !== item.label;
    })
  )
    throw INVALID_RESPONSE;
  return { ...value, criteria, evidence: rows, experienceAssessment };
}

function catalogueVersion(value: unknown): value is SkillCatalogueVersionSummary {
  return (
    record(value) &&
    hasId(value['id']) &&
    version(value['version']) &&
    (value['version'] === 1
      ? value['previousVersionId'] === null
      : hasId(value['previousVersionId'])) &&
    hash(value['contentSha256Hash']) &&
    hasId(value['publishedByUserId']) &&
    isTimestamp(value['publishedAtUtc'])
  );
}

export function catalogueResponse(value: unknown): SkillCatalogueResponse {
  if (
    !record(value) ||
    typeof value['canPublish'] !== 'boolean' ||
    !string(value['reviewReason']) ||
    !Array.isArray(value['entries']) ||
    !array(value['versionIndex'], catalogueVersion)
  )
    throw INVALID_RESPONSE;
  const { entries, versionIndex, reviewReason, canPublish } = value;
  if (value['version'] === 0) {
    if (
      value['id'] !== EMPTY_ID ||
      value['publishedByUserId'] !== EMPTY_ID ||
      value['previousVersionId'] !== null ||
      value['contentSha256Hash'] !== '' ||
      reviewReason !== '' ||
      !string(value['publishedAtUtc']) ||
      !/^0001-01-01T00:00:00(?:\.0+)?Z?$/.test(value['publishedAtUtc']) ||
      entries.length ||
      versionIndex.length
    )
      throw INVALID_RESPONSE;
    return {
      id: EMPTY_ID,
      version: 0,
      previousVersionId: null,
      contentSha256Hash: '',
      reviewReason,
      publishedByUserId: EMPTY_ID,
      publishedAtUtc: value['publishedAtUtc'],
      entries: [],
      versionIndex,
      canPublish,
    };
  }
  if (
    !catalogueVersion(value) ||
    !versionIndex.length ||
    versionIndex.length !== value.version ||
    versionIndex.some(
      (item, index) =>
        item.version !== value.version - index ||
        (index > 0 && !sameId(versionIndex[index - 1].previousVersionId, item.id)),
    ) ||
    !sameId(versionIndex[0].id, value.id) ||
    versionIndex[0].previousVersionId !== value.previousVersionId ||
    versionIndex[0].contentSha256Hash !== value.contentSha256Hash ||
    versionIndex[0].publishedByUserId !== value.publishedByUserId ||
    versionIndex[0].publishedAtUtc !== value.publishedAtUtc
  )
    throw INVALID_RESPONSE;
  const parsedEntries = entries.map((item: unknown) => {
    if (!record(item) || !string(item['canonicalName']) || !array(item['synonyms'], string))
      throw INVALID_RESPONSE;
    return { canonicalName: item['canonicalName'], synonyms: item['synonyms'] };
  });
  if (
    reviewReason.length < 3 ||
    reviewReason.length > 1000 ||
    /\p{Cc}/u.test(reviewReason) ||
    parsedEntries.length < 1 ||
    parsedEntries.length > 500 ||
    parsedEntries.some(
      (item) =>
        item.synonyms.length > 50 ||
        [item.canonicalName, ...item.synonyms].some(
          (name) => !label(name) || name.length > 100 || /[\p{Cc}\ud800-\udfff]/u.test(name),
        ),
    )
  )
    throw INVALID_RESPONSE;
  return { ...value, entries: parsedEntries, versionIndex, reviewReason, canPublish };
}

const messages: Readonly<Record<string, string>> = {
  confirmed_review_required: 'Confirm the latest saved CV review before generating a match.',
  revision_not_approved: 'The review criteria revision needs verified CEO approval.',
  skill_catalogue_required: 'Publish an approved skill catalogue before generating a match.',
  matching_write_conflict:
    'Another matching operation changed the history. Refresh to reconcile the runs.',
  duplicate_skill_criteria:
    'The approved criteria contain duplicate skills or aliases. Review the vacancy criteria and catalogue.',
  invalid_matching_source:
    'The confirmed review or criteria could not be verified. Refresh the application and review its sources.',
  invalid_catalogue: 'The skill catalogue could not be validated. Check the skills and aliases.',
  document_not_available: 'The submitted CV is unavailable or could not pass integrity checks.',
  catalogue_integrity_error:
    'The published catalogue failed integrity checks. Contact your HR360 administrator.',
  matching_database_error:
    'Matching is temporarily unavailable. Refresh when the service is available.',
  application_not_found: 'This application is unavailable.',
  match_not_found: 'This matching run is unavailable.',
  catalogue_version_conflict:
    'Another publication changed the catalogue. Refresh and reconcile your draft.',
  catalogue_no_change: 'The normalized catalogue is unchanged. Edit the entries before publishing.',
  catalogue_database_error: 'The catalogue service is temporarily unavailable.',
  forbidden: 'Your account does not have access to this operation.',
  rule_version_changed: 'Matching rule version changed.',
  document_changed: 'Submitted document changed.',
  source_hash_changed: 'Submitted document content changed.',
  review_version_changed: 'Confirmed review version changed.',
  vacancy_revision_changed: 'Review criteria revision changed.',
  skill_catalogue_version_changed: 'Published skill catalogue changed.',
};

export function errorCode(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return '';
  const body: unknown = error.error;
  return record(body) && string(body['code']) ? body['code'] : '';
}

export function reasonLabel(reason: string): string {
  return Object.hasOwn(messages, reason)
    ? messages[reason]
    : 'A matching prerequisite or source changed.';
}

export function requestError(error: unknown, fallback: string): string {
  const code = errorCode(error);
  if (Object.hasOwn(messages, code)) return messages[code];
  if (error === INVALID_RESPONSE) return 'The server response could not be verified.';
  if (!(error instanceof HttpErrorResponse)) return fallback;
  switch (error.status) {
    case 0:
      return 'The server could not be reached.';
    case 401:
      return 'Your session expired. Sign in again.';
    case 403:
      return messages['forbidden'];
    case 404:
      return 'The requested record is unavailable.';
    case 503:
      return 'The service is temporarily unavailable.';
    default:
      return fallback;
  }
}
