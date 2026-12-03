import type { CvMatchResponse, MatchResult, SkillCatalogueResponse } from './matching.models';

export const ID = '11111111-1111-4111-8111-111111111111';
export const DOCUMENT = '22222222-2222-4222-8222-222222222222';
export const REVIEW = '33333333-3333-4333-8333-333333333333';
export const REVISION = '44444444-4444-4444-8444-444444444444';
export const CATALOGUE = '55555555-5555-4555-8555-555555555555';
export const RUN = '66666666-6666-4666-8666-666666666666';
export const OTHER = '77777777-7777-4777-8777-777777777777';
export const ORIGINAL = '88888888-8888-4888-8888-888888888888';
export const ACTOR = '99999999-9999-4999-8999-999999999999';
const EMPTY = '00000000-0000-0000-0000-000000000000';
export const DATE = '2026-12-02T12:00:00Z';
export const HASH = 'a'.repeat(64);

export const blank: SkillCatalogueResponse = {
  id: EMPTY,
  previousVersionId: null,
  version: 0,
  contentSha256Hash: '',
  reviewReason: '',
  publishedByUserId: EMPTY,
  publishedAtUtc: '0001-01-01T00:00:00',
  entries: [],
  versionIndex: [],
  canPublish: true,
};
export const versionOne = {
  id: CATALOGUE,
  previousVersionId: null,
  version: 1,
  contentSha256Hash: HASH,
  publishedByUserId: ACTOR,
  publishedAtUtc: DATE,
};
export const published: SkillCatalogueResponse = {
  ...versionOne,
  reviewReason: 'Reviewed entries',
  entries: [{ canonicalName: 'SQL', synonyms: ['Structured Query Language'] }],
  versionIndex: [versionOne],
  canPublish: true,
};
export const result: MatchResult = {
  id: RUN,
  applicationId: ID,
  documentId: DOCUMENT,
  vacancyRevisionId: REVISION,
  cvReviewVersionId: REVIEW,
  skillCatalogueVersionId: CATALOGUE,
  version: 1,
  ruleVersion: 'nexahr-weighted-skills-v1',
  sourceSha256Hash: HASH,
  inputSha256Hash: HASH,
  matchedWeight: 2,
  totalWeight: 3,
  score: 66.67,
  scoreStatus: 'Scored',
  isStale: false,
  staleReasons: [],
  createdAtUtc: DATE,
  criteria: [
    { id: ID, kind: 'RequiredSkill', label: 'SQL', weight: 2 },
    { id: OTHER, kind: 'PreferredSkill', label: 'TypeScript', weight: 1 },
    { id: ORIGINAL, kind: 'ReviewFlag', label: 'Verify certification', weight: 0 },
  ],
  evidence: [
    {
      criterionId: ID,
      kind: 'RequiredSkill',
      label: 'SQL',
      weight: 2,
      status: 'Matched',
      reviewedSkillIndex: 0,
      reviewedSkill: 'SQL',
      awardedWeight: 2,
    },
    {
      criterionId: OTHER,
      kind: 'PreferredSkill',
      label: 'TypeScript',
      weight: 1,
      status: 'NotEvidenced',
      reviewedSkillIndex: null,
      reviewedSkill: null,
      awardedWeight: 0,
    },
  ],
  experienceAssessment: {
    assessment: {
      requiredYears: 2,
      evidencedMonths: 12,
      evidencedYears: 1,
      completeRecords: 1,
      incompleteRecords: 2,
      status: 'InsufficientEvidence',
      assessmentDate: '2026-12-02',
    },
    reviewFlags: [
      { criterionId: ORIGINAL, label: 'Verify certification', status: 'RequiresHumanReview' },
    ],
  },
};
export const summary: CvMatchResponse = {
  ...result,
  criteria: null,
  evidence: null,
  experienceAssessment: null,
};
export const profile = {
  userId: ACTOR,
  fullName: 'HR Reviewer',
  email: 'hr@example.test',
  phoneNumber: null,
  role: 'HRManager' as const,
  isActive: true,
  emailConfirmed: true,
};
export const application = {
  applicationId: ID,
  documentId: DOCUMENT,
  vacancyId: OTHER,
  vacancyRevisionId: ORIGINAL,
  stage: 'Shortlisted',
  jobTitle: 'Data engineer',
  candidateName: 'Private candidate',
};
export const workspace = {
  applicationId: ID,
  vacancyId: OTHER,
  applicationVacancyRevisionId: ORIGINAL,
  reviewVacancyRevisionId: REVISION,
  document: { documentId: DOCUMENT, scanStatus: 'Clean' },
  latestReview: {
    reviewVersionId: REVIEW,
    documentId: DOCUMENT,
    vacancyRevisionId: REVISION,
    version: 3,
    status: 'Confirmed',
    confirmedAtUtc: DATE,
  },
};
