import { HttpErrorResponse } from '@angular/common/http';

import { hasId, isTimestamp, sameId } from '../cv-review/cv-review-lifecycle';
import type {
  AiAnalysisResponse,
  AiConfigurationStatus,
  AiConsentNotice,
  AiCriterionReference,
  AiEvidenceReference,
  AiInputResponse,
  AiPreparedInput,
  AiValidatedOutput,
  StartAiAnalysisRequest,
} from './ai-analysis.models';

export const BAD_AI_RESPONSE = new Error('The AI response could not be verified.');

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function array<T>(value: unknown, guard: (value: unknown) => value is T): value is readonly T[] {
  return Array.isArray(value) && value.every(guard);
}
function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}
const hash = (value: unknown): value is string => text(value) && /^[a-f0-9]{64}$/i.test(value);
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const version = (value: unknown): value is number => count(value) && value > 0;
const criterionId = (id: unknown) => text(id) && /^C[1-9]\d{0,2}$/.test(id);
const evidenceId = (id: unknown) => text(id) && /^E[1-9]\d{0,2}$/.test(id);
const nullableText = (value: unknown) => value === null || text(value);
const nullableId = (value: unknown) => value === null || hasId(value);
const nullableDate = (value: unknown) => value === null || isTimestamp(value);

export function unwrap<T>(value: unknown, guard: (value: unknown) => value is T): T {
  if (
    !record(value) ||
    value['success'] !== true ||
    value['code'] !== 'success' ||
    typeof value['message'] !== 'string' ||
    !guard(value['data'])
  )
    throw BAD_AI_RESPONSE;
  return value['data'];
}

function notice(value: unknown): value is AiConsentNotice {
  return (
    record(value) &&
    hasId(value['processingPolicyId']) &&
    version(value['policyVersion']) &&
    [
      'provider',
      'textVersion',
      'processingPurpose',
      'dataCategories',
      'providerRetention',
      'providerAccessPolicy',
      'processingLocation',
    ].every((key) => text(value[key])) &&
    value['isOptional'] === true &&
    value['providerTrainingAllowed'] === false
  );
}

export function configuration(value: unknown): value is AiConfigurationStatus {
  if (!record(value)) return false;
  const {
    enabled,
    ready,
    readinessCode,
    provider,
    model,
    modelDigest,
    promptVersion,
    inputSchemaVersion,
    outputSchemaVersion,
    consentNotice,
    manualReviewAvailable,
    ruleBasedMatchingAvailable,
  } = value;
  return (
    typeof enabled === 'boolean' &&
    typeof ready === 'boolean' &&
    text(readinessCode) &&
    ready === (readinessCode === 'success') &&
    nullableText(provider) &&
    nullableText(model) &&
    (modelDigest === null || hash(modelDigest)) &&
    nullableText(promptVersion) &&
    (inputSchemaVersion === null || version(inputSchemaVersion)) &&
    (outputSchemaVersion === null || version(outputSchemaVersion)) &&
    (consentNotice === null || notice(consentNotice)) &&
    typeof manualReviewAvailable === 'boolean' &&
    typeof ruleBasedMatchingAvailable === 'boolean' &&
    (!ready ||
      (enabled &&
        provider === 'Ollama' &&
        text(model) &&
        hash(modelDigest) &&
        text(promptVersion) &&
        inputSchemaVersion === 1 &&
        outputSchemaVersion === 1 &&
        notice(consentNotice)))
  );
}

function criterion(value: unknown): value is AiPreparedInput['criteria'][number] {
  return (
    record(value) &&
    criterionId(value['criterionId']) &&
    (value['kind'] === 'RequiredSkill' || value['kind'] === 'PreferredSkill') &&
    text(value['label']) &&
    value['label'].length <= 100
  );
}
function evidence(value: unknown): value is AiPreparedInput['evidence'][number] {
  return record(value) && criterionId(value['criterionId']) && evidenceId(value['evidenceId']);
}
function prepared(value: unknown): value is AiPreparedInput {
  if (!record(value)) return false;
  const { schemaVersion, criteria, evidence: rows } = value;
  return (
    schemaVersion === 1 &&
    array(criteria, criterion) &&
    criteria.length > 0 &&
    criteria.length <= 100 &&
    criteria.every((item, index) => item.criterionId === `C${index + 1}`) &&
    array(rows, evidence) &&
    new Set(rows.map((row) => row.criterionId)).size === rows.length &&
    rows.every(
      (row, index) =>
        row.evidenceId === `E${index + 1}` &&
        criteria.some((item) => item.criterionId === row.criterionId),
    )
  );
}
function criterionReference(value: unknown): value is AiCriterionReference {
  return record(value) && criterionId(value['criterionId']) && hasId(value['sourceCriterionId']);
}
function evidenceReference(value: unknown): value is AiEvidenceReference {
  return record(value) && evidenceId(value['evidenceId']) && hasId(value['sourceCriterionId']);
}
function references(input: AiPreparedInput, criteria: unknown, evidenceRefs: unknown): boolean {
  return (
    array(criteria, criterionReference) &&
    array(evidenceRefs, evidenceReference) &&
    criteria.length === input.criteria.length &&
    evidenceRefs.length === input.evidence.length &&
    new Set(criteria.map((item) => item.sourceCriterionId.toLowerCase())).size ===
      criteria.length &&
    criteria.every((row, index) => row.criterionId === input.criteria[index].criterionId) &&
    evidenceRefs.every(
      (row, index) =>
        row.evidenceId === input.evidence[index].evidenceId &&
        criteria.some(
          (item) =>
            item.criterionId === input.evidence[index].criterionId &&
            sameId(row.sourceCriterionId, item.sourceCriterionId),
        ),
    )
  );
}

function source(value: Record<string, unknown>): boolean {
  return (
    ['applicationId', 'documentId', 'vacancyRevisionId', 'cvReviewVersionId', 'cvMatchRunId'].every(
      (key) => hasId(value[key]),
    ) &&
    hash(value['inputSha256Hash']) &&
    hash(value['sourceSha256Hash']) &&
    text(value['promptVersion']) &&
    version(value['inputSchemaVersion']) &&
    version(value['outputSchemaVersion']) &&
    value['requiresHumanReview'] === true
  );
}

export function inputResponse(value: unknown, applicationId: string): value is AiInputResponse {
  if (!record(value) || !source(value) || !sameId(value['applicationId'], applicationId))
    return false;
  const {
    processingPolicyId,
    applicationConsentId,
    provider,
    model,
    modelDigest,
    input,
    canStartAnalysis,
    authorizationCode,
  } = value;
  return (
    value['inputSchemaVersion'] === 1 &&
    value['outputSchemaVersion'] === 1 &&
    nullableId(processingPolicyId) &&
    nullableId(applicationConsentId) &&
    nullableText(provider) &&
    nullableText(model) &&
    (modelDigest === null || hash(modelDigest)) &&
    typeof canStartAnalysis === 'boolean' &&
    text(authorizationCode) &&
    canStartAnalysis === (authorizationCode === 'success') &&
    prepared(input) &&
    references(input, value['criterionReferences'], value['evidenceReferences']) &&
    (!canStartAnalysis ||
      (hasId(processingPolicyId) &&
        hasId(applicationConsentId) &&
        provider === 'Ollama' &&
        text(model) &&
        hash(modelDigest)))
  );
}

function output(value: unknown, input: AiPreparedInput): value is AiValidatedOutput {
  if (!record(value)) return false;
  const { strengths, gaps, interviewSuggestions } = value;
  const hasCriterion = (key: unknown) => input.criteria.some((item) => item.criterionId === key);
  const covered = new Set<unknown>();
  const cover = (key: unknown) => !covered.has(key) && !!covered.add(key);
  return (
    value['requiresHumanReview'] === true &&
    value['schemaVersion'] === 1 &&
    Array.isArray(strengths) &&
    strengths.length <= input.evidence.length &&
    strengths.every(
      (item: unknown) =>
        record(item) &&
        text(item['summary']) &&
        cover(item['criterionId']) &&
        input.evidence.some(
          (ref) => ref.criterionId === item['criterionId'] && ref.evidenceId === item['evidenceId'],
        ),
    ) &&
    Array.isArray(gaps) &&
    gaps.length <= input.criteria.length &&
    gaps.every(
      (item: unknown) =>
        record(item) &&
        text(item['summary']) &&
        hasCriterion(item['criterionId']) &&
        cover(item['criterionId']) &&
        !input.evidence.some((ref) => ref.criterionId === item['criterionId']),
    ) &&
    covered.size === input.criteria.length &&
    Array.isArray(interviewSuggestions) &&
    interviewSuggestions.length <= 10 &&
    interviewSuggestions.every(
      (item: unknown) =>
        record(item) && text(item['question']) && hasCriterion(item['criterionId']),
    )
  );
}

export function analysis(
  value: unknown,
  applicationId: string,
  analysisId?: string,
): value is AiAnalysisResponse {
  if (!record(value) || !source(value) || !sameId(value['applicationId'], applicationId))
    return false;
  const {
    id,
    processingPolicyId,
    applicationConsentId,
    provider,
    model,
    modelDigest,
    status,
    isStale,
    staleReasons,
    attemptCount,
    failureCode,
    requestedByUserId,
    createdAtUtc,
    startedAtUtc,
    completedAtUtc,
    input,
    result,
    criterionReferences,
    evidenceReferences,
  } = value;
  return (
    hasId(id) &&
    (!analysisId || sameId(id, analysisId)) &&
    hasId(processingPolicyId) &&
    hasId(applicationConsentId) &&
    version(value['version']) &&
    text(provider) &&
    text(model) &&
    hash(modelDigest) &&
    (status === 'Queued' || status === 'Processing' || status === 'Ready' || status === 'Failed') &&
    typeof isStale === 'boolean' &&
    Array.isArray(staleReasons) &&
    staleReasons.every(text) &&
    isStale === staleReasons.length > 0 &&
    count(attemptCount) &&
    nullableText(failureCode) &&
    hasId(requestedByUserId) &&
    isTimestamp(createdAtUtc) &&
    nullableDate(startedAtUtc) &&
    nullableDate(completedAtUtc) &&
    (input === null
      ? result === null && criterionReferences === null && evidenceReferences === null
      : prepared(input) &&
        references(input, criterionReferences, evidenceReferences) &&
        (status === 'Ready' ? output(result, input) : result === null))
  );
}

export function metadataOnly(value: AiAnalysisResponse): boolean {
  return (
    value.input === null &&
    value.result === null &&
    value.criterionReferences === null &&
    value.evidenceReferences === null
  );
}

export function startRequest(value: AiInputResponse): StartAiAnalysisRequest | null {
  const {
    documentId,
    vacancyRevisionId,
    cvReviewVersionId,
    cvMatchRunId,
    processingPolicyId,
    applicationConsentId,
    inputSha256Hash,
    provider,
    model,
    modelDigest,
    promptVersion,
    inputSchemaVersion,
    outputSchemaVersion,
  } = value;
  if (
    !value.canStartAnalysis ||
    !processingPolicyId ||
    !applicationConsentId ||
    provider !== 'Ollama' ||
    !model ||
    model.length > 200 ||
    !modelDigest ||
    promptVersion !== 'nexahr-evidence-analysis-v1'
  )
    return null;
  return {
    documentId,
    vacancyRevisionId,
    cvReviewVersionId,
    cvMatchRunId,
    processingPolicyId,
    applicationConsentId,
    inputSha256Hash,
    provider,
    model,
    modelDigest,
    promptVersion,
    inputSchemaVersion,
    outputSchemaVersion,
  };
}

export function errorCode(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return '';
  const value: unknown = error.error;
  return record(value) && text(value['code']) ? value['code'] : '';
}

const policyDenials = new Set([
  'ai_consent_required',
  'ai_consent_revoked',
  'ai_consent_outdated',
  'invalid_ai_consent',
  'invalid_ai_consent_timestamp',
  'ai_policy_not_enabled',
  'ai_policy_not_approved',
  'ai_provider_not_approved',
  'ai_provider_training_not_permitted',
]);

export function isAccessError(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.status === 401 || (error.status === 403 && !policyDenials.has(errorCode(error))))
  );
}

const messages: Readonly<Record<string, string>> = {
  ai_disabled: 'AI processing is disabled. Continue with CV review or deterministic matching.',
  ai_provider_not_configured:
    'An approved AI provider is not configured. Contact your HR360 administrator.',
  ai_invalid_model_configuration:
    'The provider model configuration is invalid. Contact your HR360 administrator.',
  ai_provider_unavailable:
    'The backend could not reach the configured AI provider. Refresh when it is available.',
  ai_provider_timeout: 'The configured AI provider timed out.',
  ai_provider_read_error: 'The backend could not read the provider response.',
  ai_invalid_provider_response: 'The provider returned an invalid response.',
  ai_model_not_available: 'The configured model is unavailable on the provider.',
  ai_model_digest_mismatch: 'The provider model did not match the approved digest.',
  processing_policy_required: 'An approved processing policy is required.',
  ai_policy_not_enabled: 'The AI processing policy is disabled.',
  ai_policy_not_approved: 'The AI processing policy is not approved.',
  ai_policy_incomplete: 'The AI processing policy is incomplete.',
  ai_provider_not_approved: 'The processing policy does not approve the configured provider.',
  ai_provider_training_not_permitted: 'The AI policy must prohibit provider training.',
  ai_consent_required: 'Current candidate AI consent is required.',
  ai_consent_revoked: 'The candidate withdrew AI consent.',
  ai_consent_outdated: 'The candidate’s AI consent is for an older policy.',
  invalid_ai_consent: 'The backend could not verify candidate consent.',
  invalid_ai_consent_timestamp: 'The backend could not verify the candidate consent date.',
  application_not_eligible_for_ai: 'The current application stage is ineligible for AI analysis.',
  candidate_account_not_eligible: 'The candidate account is ineligible for AI analysis.',
  confirmed_review_required: 'Confirm the latest CV review before preparing AI input.',
  revision_not_approved: 'The reviewed vacancy criteria require verified CEO approval.',
  skill_catalogue_required: 'A published skill catalogue is required.',
  matching_run_required: 'Generate a deterministic matching run first.',
  matching_run_stale: 'The latest matching run is stale. Generate a current match first.',
  document_not_available: 'The submitted CV could not be verified.',
  invalid_catalogue: 'The skill catalogue could not be validated.',
  catalogue_integrity_error: 'The skill catalogue failed integrity checks.',
  ai_skill_not_in_catalogue:
    'The approved catalogue does not cover a skill in the reviewed criteria.',
  ai_no_skill_criteria: 'The reviewed revision has no skill criteria for AI analysis.',
  duplicate_skill_criteria: 'The reviewed criteria contain duplicate skills.',
  ai_analysis_in_progress: 'An analysis is already queued or processing.',
  ai_analysis_write_conflict:
    'The analysis history changed. Refresh before requesting another run.',
  ai_configuration_changed: 'AI configuration changed. Refresh to verify the provider and model.',
  ai_authorization_changed: 'The consent or processing policy changed.',
  ai_source_version_changed: 'The review or matching source changed.',
  ai_input_hash_mismatch: 'The prepared input changed.',
  ai_input_changed: 'The prepared input changed.',
  document_changed: 'The source document changed.',
  review_version_changed: 'The confirmed review changed.',
  vacancy_revision_changed: 'The reviewed criteria revision changed.',
  matching_run_changed: 'The deterministic matching run changed.',
  source_hash_changed: 'The source document integrity reference changed.',
  ai_provider_changed: 'The AI provider changed.',
  ai_model_changed: 'The configured model changed.',
  ai_schema_or_prompt_changed: 'The prompt or schema version changed.',
  ai_processing_policy_changed: 'The processing policy changed.',
  ai_consent_changed: 'The candidate consent record changed.',
  ai_processing_timeout: 'Analysis did not finish before the processing timeout.',
  ai_processing_interrupted: 'Analysis processing was interrupted.',
  invalid_ai_output: 'The backend rejected the provider output. No verified result is available.',
  ai_saved_result_invalid: 'The saved analysis result could not be validated.',
  ai_historical_source_invalid: 'The historical analysis source could not be verified.',
};

export function aiMessage(code: string, fallback: string): string {
  return Object.hasOwn(messages, code) ? messages[code] : fallback;
}

export function aiError(error: unknown, fallback: string): string {
  if (error === BAD_AI_RESPONSE) return BAD_AI_RESPONSE.message;
  if (!(error instanceof HttpErrorResponse)) return fallback;
  const defaultMessage: Readonly<Record<number, string>> = {
    0: 'The server could not be reached.',
    401: 'Your session expired. Sign in again.',
    403: 'The backend denied this operation.',
    404: 'The requested application or analysis is unavailable.',
    409: 'An AI prerequisite or source changed.',
    429: 'Too many requests. Wait before refreshing.',
    503: 'AI services are temporarily unavailable.',
  };
  return aiMessage(errorCode(error), defaultMessage[error.status] ?? fallback);
}
