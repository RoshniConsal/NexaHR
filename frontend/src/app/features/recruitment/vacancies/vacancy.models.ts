import type { EmploymentType, WorkMode } from '../public-jobs/public-jobs.models';

export const VACANCY_STATUSES = [
  'Draft',
  'PendingApproval',
  'Approved',
  'Rejected',
  'Published',
  'Paused',
  'Closed',
] as const;

export type VacancyStatus = (typeof VACANCY_STATUSES)[number];

export type VacancyDecisionType = 'Approved' | 'Rejected';

export interface VacancyQuery {
  search?: string;
  status?: VacancyStatus;
  departmentId?: string;
  page?: number;
  pageSize?: number;
}

export interface PagedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface VacancyRevisionToken {
  vacancyRevisionId: string;
  rowVersion: string;
  revisionRowVersion: string;
}

interface VacancyFields {
  departmentId: string;
  title: string;
  employmentType: EmploymentType;
  openings: number;
  location: string;
  workMode: WorkMode;
  description: string;
  minimumExperienceYears: number | null;
  closingDate: string;
  hiringReason: string;
  requiredSkills: string[];
  preferredSkills: string[];
}

export interface VacancyInterviewCriterionInput {
  label: string;
  weight?: number;
}

export interface CreateVacancyRequest extends VacancyFields {
  interviewCriteria?: VacancyInterviewCriterionInput[];
}

export interface UpdateVacancyRequest extends CreateVacancyRequest, VacancyRevisionToken {}

export interface DecideVacancyRequest extends VacancyRevisionToken {
  decision: VacancyDecisionType;
  comment: string | null;
}

export interface CloseVacancyRequest extends VacancyRevisionToken {
  closureReason: string;
}

export interface VacancyCriterion {
  criterionId: string;
  kind: string;
  label: string;
  weight: number;
}

export const INTERVIEW_CRITERION_KIND = 'InterviewCriterion';

export function interviewCriteria(criteria: readonly VacancyCriterion[]): VacancyCriterion[] {
  return criteria.filter((criterion) => criterion.kind === INTERVIEW_CRITERION_KIND);
}

export interface VacancyDecision {
  decisionId: string;
  vacancyRevisionId: string;
  approverUserId: string;
  approverRole: string;
  decision: VacancyDecisionType;
  comment: string | null;
  atUtc: string;
}

export interface VacancyIdentity {
  vacancyId: string;
  vacancyRevisionId: string;
  revision: number;
  title: string;
  status: VacancyStatus;
}

export interface VacancyListItem extends VacancyIdentity {
  departmentId: string;
  departmentName: string;
  employmentType: EmploymentType;
  location: string;
  workMode: WorkMode;
  openings: number;
  closingDate: string;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  submittedAtUtc: string | null;
  publishedAtUtc: string | null;
  rowVersion: string;
}

export interface VacancyDetails extends VacancyListItem, VacancyFields {
  criteria: VacancyCriterion[];
  createdByUserId: string;
  revisionCreatedAtUtc: string;
  submittedByUserId: string | null;
  decision: VacancyDecision | null;
  publishedRevisionId: string | null;
  publishedByUserId: string | null;
  closedByUserId: string | null;
  closedAtUtc: string | null;
  closureReason: string | null;
  revisionRowVersion: string;
}

export interface VacancyRevision extends VacancyFields {
  vacancyRevisionId: string;
  revision: number;
  isCurrent: boolean;
  isPublishedRevision: boolean;
  isSubmitted: boolean;
  departmentName: string;
  criteria: VacancyCriterion[];
  createdByUserId: string;
  createdAtUtc: string;
  submittedByUserId: string | null;
  submittedAtUtc: string | null;
  decision: VacancyDecision | null;
  rowVersion: string;
}

export interface VacancyRevisionHistory {
  vacancyId: string;
  vacancyStatus: VacancyStatus;
  currentRevisionId: string;
  currentRevision: number;
  publishedRevisionId: string | null;
  totalRevisions: number;
  revisions: VacancyRevision[];
}

export interface VacancyOperation<T> {
  success: boolean;
  code: string;
  message: string;
  vacancy: T | null;
}

export interface CreateVacancyResponse extends VacancyIdentity {
  createdAtUtc: string;
}

export interface UpdateVacancyResponse extends VacancyIdentity, VacancyRevisionToken {
  newRevisionCreated: boolean;
  publicationPaused: boolean;
  updatedAtUtc: string;
}

export interface SubmitVacancyResponse extends VacancyIdentity, VacancyRevisionToken {
  submittedByUserId: string;
  submittedAtUtc: string;
}

export interface DecideVacancyResponse extends VacancyIdentity, VacancyRevisionToken {
  decision: VacancyDecision;
  updatedAtUtc: string;
}

export interface PublishVacancyResponse extends VacancyIdentity, VacancyRevisionToken {
  publishedRevisionId: string;
  publishedByUserId: string;
  publishedAtUtc: string;
  closingDate: string;
  isRepublication: boolean;
}

export interface CloseVacancyResponse extends VacancyIdentity, VacancyRevisionToken {
  publishedRevisionId: string;
  publishedByUserId: string;
  publishedAtUtc: string;
  closedByUserId: string;
  closedAtUtc: string;
  closureReason: string;
}

export interface DepartmentLookupItem {
  departmentId: string;
  name: string;
  description: string | null;
  isArchived: boolean;
  createdAtUtc: string | null;
  updatedAtUtc: string | null;
  archivedAtUtc: string | null;
  rowVersion: string | null;
}

export function revisionToken(vacancy: VacancyDetails): VacancyRevisionToken {
  return {
    vacancyRevisionId: vacancy.vacancyRevisionId,
    rowVersion: vacancy.rowVersion,
    revisionRowVersion: vacancy.revisionRowVersion,
  };
}
