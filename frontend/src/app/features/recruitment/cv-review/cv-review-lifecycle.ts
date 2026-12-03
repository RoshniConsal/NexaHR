import { validApplicationRowVersion } from '../applications/hr-stage-transition.rules';
import type { VacancyRevision, VacancyRevisionHistory } from '../vacancies/vacancy.models';
import { isCvStructuredValues } from './cv-extraction.models';
import { isCvDuplicateResolution, validateCvDraft } from './cv-review-draft.validation';
import type {
  CvReviewDuplicateFlagsResponse,
  CvReviewHistoryResponse,
  CvReviewVersionResponse,
  CvReviewWorkspaceResponse,
} from './cv-review.models';

export const REVIEW_PAGE_SIZE = 20;
export const MAX_REVIEW_PAGE = 100_000;
export const MAX_REVIEW_VERSION = 2_147_483_647;
const CHANGED_FIELDS = new Set([
  'fullName',
  'email',
  'phoneNumber',
  'skills',
  'education',
  'experience',
  'duplicateResolution.email',
  'duplicateResolution.phone',
]);

export function hasId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) &&
    value !== '00000000-0000-0000-0000-000000000000'
  );
}

export function sameId(value: unknown, expected: string): boolean {
  return hasId(value) && value.toLowerCase() === expected.toLowerCase();
}

export function sameNullableId(value: unknown, expected: string | null): boolean {
  return expected === null ? value === null : sameId(value, expected);
}

export function isTimestamp(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

export function isEarlierTimestamp(value: string, reference: string): boolean {
  const chronologicalOrder = Date.parse(value) - Date.parse(reference);
  if (chronologicalOrder !== 0) return chronologicalOrder < 0;

  // Date.parse rounds to milliseconds; API timestamps also carry .NET sub-millisecond ticks.
  const fraction = (utc: string) =>
    (utc.match(/\.(\d+)(?:Z|[+-]\d{2}:\d{2})$/i)?.[1] ?? '').padEnd(7, '0');
  return fraction(value) < fraction(reference);
}

export function matchesDuplicateFlags(
  review: CvReviewVersionResponse,
  flags: CvReviewDuplicateFlagsResponse,
): boolean {
  return (
    flags?.source === 'CurrentReview' &&
    typeof flags.duplicateEmailFlag === 'boolean' &&
    typeof flags.duplicatePhoneFlag === 'boolean' &&
    review.duplicateResolution.emailResolution ===
      (flags.duplicateEmailFlag ? 'Acknowledged' : 'NoDuplicate') &&
    review.duplicateResolution.phoneResolution ===
      (flags.duplicatePhoneFlag ? 'Acknowledged' : 'NoDuplicate')
  );
}

export function confirmationIssue(workspace: CvReviewWorkspaceResponse): string {
  const draft = workspace.latestReview;
  if (draft?.status === 'Confirmed') return 'The latest review is already confirmed.';
  if (!draft) return 'Save a CV review draft before confirming.';
  if (!draft.reviewedValues.fullName || !draft.reviewedValues.email) {
    return 'Enter and save the reviewed full name and email before confirming.';
  }
  if (
    Object.keys(
      validateCvDraft({
        values: draft.reviewedValues,
        duplicateResolution: draft.duplicateResolution,
      }),
    ).length
  ) {
    return 'Correct and save the reviewed fields and duplicate resolutions before confirming.';
  }
  if (!matchesDuplicateFlags(draft, workspace.duplicateFlags)) {
    return 'Resolve the current email and phone duplicate flags and save the draft before confirming.';
  }
  return '';
}

export function approvedTargets(
  history: VacancyRevisionHistory,
  workspace: CvReviewWorkspaceResponse,
): readonly VacancyRevision[] | null {
  if (
    !sameId(history?.vacancyId, workspace.vacancyId) ||
    !Array.isArray(history.revisions) ||
    history.totalRevisions !== history.revisions.length ||
    history.revisions.some((item) => !hasId(item?.vacancyRevisionId)) ||
    new Set(history.revisions.map((item) => item.vacancyRevisionId.toLowerCase())).size !==
      history.revisions.length
  )
    return null;

  return history.revisions.filter(
    (item) =>
      !sameId(item.vacancyRevisionId, workspace.reviewVacancyRevisionId) &&
      Number.isSafeInteger(item.revision) &&
      item.revision > 0 &&
      typeof item.title === 'string' &&
      item.isSubmitted === true &&
      hasId(item.submittedByUserId) &&
      isTimestamp(item.submittedAtUtc) &&
      item.decision?.approverRole === 'CEO' &&
      item.decision.decision === 'Approved' &&
      sameId(item.decision.vacancyRevisionId, item.vacancyRevisionId) &&
      isTimestamp(item.decision.atUtc) &&
      !isEarlierTimestamp(item.decision.atUtc, item.submittedAtUtc) &&
      Array.isArray(item.criteria),
  );
}

export function validReviewRecord(review: CvReviewVersionResponse, documentId: string): boolean {
  return (
    hasId(review?.reviewVersionId) &&
    sameId(review.documentId, documentId) &&
    hasId(review.vacancyRevisionId) &&
    hasId(review.reviewerUserId) &&
    (review.extractionRunId === null || hasId(review.extractionRunId)) &&
    Number.isSafeInteger(review.version) &&
    review.version > 0 &&
    review.version <= MAX_REVIEW_VERSION &&
    (review.version === 1
      ? review.previousReviewVersionId === null
      : hasId(review.previousReviewVersionId)) &&
    isTimestamp(review.createdAtUtc) &&
    (review.status === 'Draft'
      ? review.confirmedAtUtc === null
      : review.status === 'Confirmed' && isTimestamp(review.confirmedAtUtc)) &&
    validApplicationRowVersion(review.rowVersion) &&
    isCvStructuredValues(review.reviewedValues) &&
    isCvDuplicateResolution(review.duplicateResolution) &&
    Array.isArray(review.changedFields) &&
    review.changedFields.every(
      (field: unknown) => typeof field === 'string' && CHANGED_FIELDS.has(field),
    ) &&
    new Set(review.changedFields).size === review.changedFields.length
  );
}

export function validHistoryPage(
  response: CvReviewHistoryResponse,
  workspace: CvReviewWorkspaceResponse,
  page: number,
): boolean {
  if (
    !sameId(response?.applicationId, workspace.applicationId) ||
    !sameId(response.documentId, workspace.document.documentId) ||
    !sameId(response.applicationVacancyRevisionId, workspace.applicationVacancyRevisionId) ||
    !hasId(response.reviewVacancyRevisionId) ||
    !validApplicationRowVersion(response.applicationRowVersion) ||
    response.page !== page ||
    response.pageSize !== REVIEW_PAGE_SIZE ||
    !Number.isSafeInteger(response.totalCount) ||
    response.totalCount < 0 ||
    response.totalCount > MAX_REVIEW_VERSION ||
    response.totalPages !== Math.ceil(response.totalCount / REVIEW_PAGE_SIZE) ||
    !Array.isArray(response.items)
  )
    return false;

  const firstVersion = response.totalCount - (page - 1) * REVIEW_PAGE_SIZE;
  const latestValid =
    response.totalCount === 0
      ? response.latestReviewVersionId === null &&
        response.latestReviewVersion === null &&
        response.latestReviewStatus === null
      : hasId(response.latestReviewVersionId) &&
        response.latestReviewVersion === response.totalCount &&
        (response.latestReviewStatus === 'Draft' || response.latestReviewStatus === 'Confirmed');
  return (
    latestValid &&
    response.items.length === Math.max(0, Math.min(firstVersion, REVIEW_PAGE_SIZE)) &&
    response.items.every(
      (review, index) =>
        validReviewRecord(review, response.documentId) &&
        review.version === firstVersion - index &&
        (index === 0 ||
          sameId(response.items[index - 1].previousReviewVersionId, review.reviewVersionId)) &&
        (review.version !== response.latestReviewVersion ||
          (sameId(review.reviewVersionId, response.latestReviewVersionId!) &&
            review.status === response.latestReviewStatus)),
    )
  );
}
