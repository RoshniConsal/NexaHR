export interface AiConsentNotice {
  provider: string;
  processingPolicyId: string;
  policyVersion: number;
  textVersion: string;
  processingPurpose: string;
  dataCategories: string;
  providerRetention: string;
  providerTrainingAllowed: boolean;
  providerAccessPolicy: string;
  processingLocation: string;
  isOptional: boolean;
}

export interface AiConfigurationStatus {
  enabled: boolean;
  ready: boolean;
  readinessCode: string;
  provider: string | null;
  model: string | null;
  modelDigest: string | null;
  promptVersion: string | null;
  inputSchemaVersion: number | null;
  outputSchemaVersion: number | null;
  consentNotice: AiConsentNotice | null;
  manualReviewAvailable: boolean;
  ruleBasedMatchingAvailable: boolean;
}

export interface AiPreparedInput {
  schemaVersion: 1;
  criteria: readonly {
    criterionId: string;
    kind: 'RequiredSkill' | 'PreferredSkill';
    label: string;
  }[];
  evidence: readonly { evidenceId: string; criterionId: string }[];
}

export interface AiCriterionReference {
  criterionId: string;
  sourceCriterionId: string;
}
export interface AiEvidenceReference {
  evidenceId: string;
  sourceCriterionId: string;
}

export interface StartAiAnalysisRequest {
  documentId: string;
  vacancyRevisionId: string;
  cvReviewVersionId: string;
  cvMatchRunId: string;
  processingPolicyId: string;
  applicationConsentId: string;
  inputSha256Hash: string;
  provider: string;
  model: string;
  modelDigest: string;
  promptVersion: string;
  inputSchemaVersion: 1;
  outputSchemaVersion: 1;
}

export interface AiInputResponse extends Omit<
  StartAiAnalysisRequest,
  'processingPolicyId' | 'applicationConsentId' | 'provider' | 'model' | 'modelDigest'
> {
  applicationId: string;
  processingPolicyId: string | null;
  applicationConsentId: string | null;
  provider: string | null;
  model: string | null;
  modelDigest: string | null;
  sourceSha256Hash: string;
  input: AiPreparedInput;
  criterionReferences: readonly AiCriterionReference[];
  evidenceReferences: readonly AiEvidenceReference[];
  canStartAnalysis: boolean;
  authorizationCode: string;
  requiresHumanReview: true;
}

export interface AiValidatedOutput {
  schemaVersion: 1;
  strengths: readonly { criterionId: string; evidenceId: string; summary: string }[];
  gaps: readonly { criterionId: string; summary: string }[];
  interviewSuggestions: readonly { criterionId: string; question: string }[];
  requiresHumanReview: true;
}

export interface AiAnalysisResponse extends Omit<
  StartAiAnalysisRequest,
  'inputSchemaVersion' | 'outputSchemaVersion'
> {
  id: string;
  applicationId: string;
  version: number;
  inputSchemaVersion: number;
  outputSchemaVersion: number;
  sourceSha256Hash: string;
  status: 'Queued' | 'Processing' | 'Ready' | 'Failed';
  isStale: boolean;
  staleReasons: readonly string[];
  attemptCount: number;
  failureCode: string | null;
  requestedByUserId: string;
  createdAtUtc: string;
  startedAtUtc: string | null;
  completedAtUtc: string | null;
  requiresHumanReview: true;
  input: AiPreparedInput | null;
  result: AiValidatedOutput | null;
  criterionReferences: readonly AiCriterionReference[] | null;
  evidenceReferences: readonly AiEvidenceReference[] | null;
}
