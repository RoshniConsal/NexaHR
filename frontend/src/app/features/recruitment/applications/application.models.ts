export const SUBMISSION_CONSENT_VERSION = 'submission-dev-v1';

export const SUBMISSION_CONSENT_TEXT =
  'I consent to NexaHR processing my submitted ' +
  'application, contact details and selected CV ' +
  'for recruitment and human review of this vacancy. ' +
  'This consent does not authorize AI processing ' +
  'or external AI provider access.';

export interface ApplicationQuery {
  vacancyId?: string;
  stage?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface ApplicationResponse {
  applicationId: string;
  vacancyId: string;
  vacancyRevisionId: string;
  documentId: string;
  jobTitle: string;
  stage: string;
  appliedAtUtc: string;
  updatedAtUtc: string | null;
  rowVersion: string;
}

export interface ApplicationListItem {
  applicationId: string;
  vacancyId: string;
  vacancyRevisionId: string;
  documentId: string;
  jobTitle: string;
  departmentName: string;
  stage: string;
  appliedAtUtc: string;
  updatedAtUtc: string | null;
  candidateUserId: string | null;
  candidateName: string | null;
  rowVersion: string | null;
}

export interface ApplicationListResponse {
  items: ApplicationListItem[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface SubmitApplicationRequest {
  vacancyId: string;
  vacancyRevisionId: string;
  documentId: string;
  consentGranted: boolean;
  consentTextVersion: string;
}

export interface ApplicationOperationResponse {
  success: boolean;
  code: string;
  message: string;
  application: ApplicationResponse | null;
}

export interface ApplicationAiConsent {
  consentId: string;
  provider: string;
  processingPolicyId: string;
  textVersion: string;
  granted: boolean;
  atUtc: string;
}

export interface ApplicationAiConsentPolicy {
  isConfigured: boolean;
  canGrant: boolean;
  canRevoke: boolean;
  realDataProcessingEnabled: boolean;
  processingPolicyId: string | null;
  policyVersion: number | null;
  provider: string | null;
  textVersion: string | null;
  consentText: string | null;
  granted: boolean;
  latestConsentId: string | null;
  latestConsentAtUtc: string | null;
}

export interface ApplicationDetails extends ApplicationListItem {
  aiConsents: ApplicationAiConsent[] | null;
  aiConsentPolicy: ApplicationAiConsentPolicy | null;
}

export interface ApplicationTimelineEvent {
  eventId: string;
  fromStage: string | null;
  toStage: string;
  atUtc: string;
  actorUserId: string | null;
  actorRole: string | null;
  reason: string | null;
}

export interface ApplicationTimelineResponse {
  applicationId: string;
  currentStage: string;
  events: ApplicationTimelineEvent[];
}

export interface ApplicationStageTransitionRequest {
  targetStage: string;
  reason?: string | null;
  rowVersion: string;
}

export interface ApplicationWithdrawalRequest {
  reason: string;
  rowVersion: string;
}

export interface ApplicationStageChangeResponse {
  applicationId: string;
  eventId: string;
  previousStage: string;
  currentStage: string;
  atUtc: string;
  rowVersion: string;
}

export interface ApplicationAiConsentRequest {
  provider: string;
  processingPolicyId: string;
  textVersion: string;
  granted: boolean;
  rowVersion: string;
}

export interface ApplicationAiConsentUpdateResponse {
  applicationId: string;
  consent: ApplicationAiConsent;
  stage: string;
  rowVersion: string;
  changed: boolean;
}
