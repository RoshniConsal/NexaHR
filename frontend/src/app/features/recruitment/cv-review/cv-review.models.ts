import type { CvExtractionStatus } from './cv-extraction.models';

export type CvReviewStatus = 'Draft' | 'Confirmed';

export interface CvReviewConfirmationRequest {
  documentId: string;
  documentVersion: number;
  vacancyRevisionId: string;
  applicationRowVersion: string;
  expectedReviewVersionId: string;
  expectedReviewRowVersion: string;
  expectedExtractionRunId: string | null;
  expectedExtractionRowVersion: string | null;
}

export interface CvReviewConfirmationResponse {
  readonly applicationId: string;
  readonly documentId: string;
  readonly vacancyRevisionId: string;
  readonly applicationRowVersion: string;
  readonly stage: string;
  readonly review: CvReviewVersionResponse;
  readonly duplicateFlags: CvReviewDuplicateFlagsResponse;
}

export interface CvReviewDraftRequest {
  documentId: string;
  documentVersion: number;
  vacancyRevisionId: string;
  applicationRowVersion: string;
  expectedReviewVersionId: string | null;
  expectedReviewRowVersion: string | null;
  expectedExtractionRunId: string | null;
  expectedExtractionRowVersion: string | null;
  values: CvStructuredValues;
  duplicateResolution: CvDuplicateResolutionValues;
}

export interface CvReviewDraftResponse {
  readonly applicationId: string;
  readonly documentId: string;
  readonly vacancyRevisionId: string;
  readonly applicationRowVersion: string;
  readonly review: CvReviewVersionResponse;
  readonly duplicateFlags: CvReviewDuplicateFlagsResponse;
  readonly hasMaterialChanges: boolean;
  readonly confirmationInvalidated: boolean;
}

export interface CvReviewHistoryQuery {
  page?: number;
  pageSize?: number;
}

export interface CvReviewHistoryResponse {
  readonly applicationId: string;
  readonly documentId: string;
  readonly applicationVacancyRevisionId: string;
  readonly reviewVacancyRevisionId: string;
  readonly applicationRowVersion: string;
  readonly page: number;
  readonly pageSize: number;
  readonly totalCount: number;
  readonly totalPages: number;
  readonly latestReviewVersionId: string | null;
  readonly latestReviewVersion: number | null;
  readonly latestReviewStatus: CvReviewStatus | null;
  readonly items: readonly CvReviewVersionResponse[];
}

export interface CvReviewRevalidationRequest {
  documentId: string;
  documentVersion: number;
  currentVacancyRevisionId: string;
  targetVacancyRevisionId: string;
  applicationRowVersion: string;
  expectedReviewVersionId: string;
  expectedReviewRowVersion: string;
  expectedExtractionRunId: string | null;
  expectedExtractionRowVersion: string | null;
}

export interface CvReviewRevalidationResponse {
  readonly applicationId: string;
  readonly documentId: string;
  readonly applicationVacancyRevisionId: string;
  readonly previousReviewVacancyRevisionId: string;
  readonly reviewVacancyRevisionId: string;
  readonly applicationRowVersion: string;
  readonly stage: string;
  readonly review: CvReviewVersionResponse;
  readonly duplicateFlags: CvReviewDuplicateFlagsResponse;
  readonly confirmationInvalidated: boolean;
  readonly requiresConfirmation: boolean;
}

export interface CvReviewWorkspaceResponse {
  readonly applicationId: string;
  readonly vacancyId: string;
  readonly applicationVacancyRevisionId: string;
  readonly reviewVacancyRevisionId: string;
  readonly jobTitle: string;
  readonly stage: string;
  readonly appliedAtUtc: string;
  readonly applicationRowVersion: string;
  readonly document: CvReviewDocumentResponse;
  readonly profileDefaults: CvReviewProfileDefaultsResponse;
  readonly duplicateFlags: CvReviewDuplicateFlagsResponse;
  readonly latestExtraction: CvReviewExtractionResponse | null;
  readonly latestReview: CvReviewVersionResponse | null;
}

export interface CvReviewDocumentResponse {
  readonly documentId: string;
  readonly version: number;
  readonly originalFileName: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly scanStatus: string;
  readonly uploadedAtUtc: string;
  readonly contentUrl: string | null;
  readonly canAccessContent: boolean;
}

export interface CvReviewProfileDefaultsResponse {
  readonly candidateUserId: string;
  readonly fullName: string | null;
  readonly email: string | null;
  readonly phoneNumber: string | null;
  readonly skills: string | null;
  readonly education: string | null;
  readonly source: 'CandidateProfile';
}

export interface CvReviewDuplicateFlagsResponse {
  readonly duplicateEmailFlag: boolean;
  readonly duplicatePhoneFlag: boolean;
  readonly source: 'ApplicationSubmission' | 'CurrentReview';
}

export interface CvReviewExtractionResponse {
  readonly extractionRunId: string;
  readonly rowVersion: string;
  readonly documentId: string;
  readonly version: number;
  readonly parserVersion: string;
  readonly status: CvExtractionStatus;
  readonly createdAtUtc: string;
  readonly startedAtUtc: string | null;
  readonly completedAtUtc: string | null;
  readonly failureCode: string | null;
  readonly extractedValues: CvStructuredValues | null;
  readonly evidence: readonly CvFieldEvidence[] | null;
}

export interface CvReviewVersionResponse {
  readonly reviewVersionId: string;
  readonly documentId: string;
  readonly vacancyRevisionId: string;
  readonly extractionRunId: string | null;
  readonly previousReviewVersionId: string | null;
  readonly reviewerUserId: string;
  readonly version: number;
  readonly status: CvReviewStatus;
  readonly reviewedValues: CvStructuredValues;
  readonly duplicateResolution: CvDuplicateResolutionValues;
  readonly changedFields: readonly string[];
  readonly createdAtUtc: string;
  readonly confirmedAtUtc: string | null;
  readonly rowVersion: string;
}

export interface CvStructuredValues {
  readonly schemaVersion: 1;
  readonly fullName: string | null;
  readonly email: string | null;
  readonly phoneNumber: string | null;
  readonly skills: readonly string[];
  readonly education: readonly CvEducationValue[];
  readonly experience: readonly CvExperienceValue[];
}

export interface CvEducationValue {
  readonly institution: string | null;
  readonly qualification: string | null;
  readonly fieldOfStudy: string | null;
  readonly startYear: number | null;
  readonly endYear: number | null;
  readonly isOngoing: boolean | null;
}

export interface CvExperienceValue {
  readonly employer: string | null;
  readonly jobTitle: string | null;
  readonly startYear: number | null;
  readonly startMonth: number | null;
  readonly endYear: number | null;
  readonly endMonth: number | null;
  readonly isCurrent: boolean | null;
  readonly description: string | null;
}

export interface CvFieldEvidence {
  readonly field: string;
  readonly itemIndex: number | null;
  readonly pageNumber: number | null;
  readonly paragraphNumber: number | null;
}

export interface CvDuplicateResolutionValues {
  readonly emailResolution: 'NoDuplicate' | 'Acknowledged' | null;
  readonly phoneResolution: 'NoDuplicate' | 'Acknowledged' | null;
  readonly emailReason: string | null;
  readonly phoneReason: string | null;
}
