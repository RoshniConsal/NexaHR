import type {
  ProcessingPolicyResponse,
  RetentionCategory,
  RetentionAction,
  RetentionPreviewRequest,
  RetentionPreviewResponse,
  CreateRetentionRunRequest,
  RetentionRunResponse,
} from '../../models/privacy.models';

import {
  isPrivacyGuid,
  isUtcTimestamp,
  isRetentionAction,
} from '../processing-policy/policy-validation';

export const RETENTION_CATEGORIES = [
  'Candidate',
  'Employment',
  'Audit',
] as const;

export const RETENTION_BLOCK_CODES = {
  Candidate: 'retention_integration_pending',
  Employment: 'employment_termination_evidence_required',
  Audit: 'audit_retention_mapping_required',
} as const;

export function isRetentionCategory(
  value: unknown,
): value is RetentionCategory {
  return RETENTION_CATEGORIES.some(
    category => category === value,
  );
}

export function isPolicyVersion(
  value: unknown,
): value is number {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 2147483647;
}

export function isMaxRecords(
  value: unknown,
): value is number {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 1000;
}

export function canManageRetention(
  policy: ProcessingPolicyResponse | null,
): boolean {
  return policy !== null &&
    policy.isConfigured === true &&
    policy.isRestricted === false &&
    policy.realDataProcessingEnabled === false &&
    isPolicyVersion(policy.version);
}

export function expectedRetentionAction(
  policy: ProcessingPolicyResponse,
  category: RetentionCategory,
): RetentionAction | null {
  switch (category) {
    case 'Candidate':
      return policy.candidateRetentionAction;

    case 'Employment':
      return policy.employmentRetentionAction;

    case 'Audit':
      return policy.auditRetentionAction;
  }
}

export function createPreviewRequest(
  policy: ProcessingPolicyResponse | null,
  category: unknown,
  maxRecords: unknown,
): RetentionPreviewRequest | null {
  if (
    !policy ||
    !canManageRetention(policy) ||
    !isPolicyVersion(policy.version) ||
    !isRetentionCategory(category) ||
    !isMaxRecords(maxRecords) ||
    !isRetentionAction(
      expectedRetentionAction(policy, category),
    )
  ) {
    return null;
  }

  return {
    dataCategory: category,
    policyVersion: policy.version,
    maxRecords,
  };
}

export function matchesRetentionRequest(
  value: {
    policyVersion: number;
    dataCategory: RetentionCategory;
    maxRecords: number;
  },
  request: RetentionPreviewRequest,
): boolean {
  return value.policyVersion === request.policyVersion &&
    value.dataCategory === request.dataCategory &&
    value.maxRecords === request.maxRecords;
}

export function isBlockedPreview(
  preview: RetentionPreviewResponse,
  request: RetentionPreviewRequest,
  policy: ProcessingPolicyResponse,
): boolean {
  if (
    !preview ||
    !canManageRetention(policy) ||
    !isRetentionCategory(request.dataCategory) ||
    !isMaxRecords(request.maxRecords) ||
    request.policyVersion !== policy.version
  ) {
    return false;
  }

  return matchesRetentionRequest(preview, request) &&
    isRetentionAction(preview.action) &&
    preview.action === expectedRetentionAction(
      policy,
      request.dataCategory,
    ) &&
    preview.status === 'Blocked' &&
    preview.canExecute === false &&
    preview.eligibleCount === null &&
    preview.heldCount === null &&
    preview.blockReason ===
      RETENTION_BLOCK_CODES[request.dataCategory] &&
    (
      preview.cutoffUtc === null ||
      isUtcTimestamp(preview.cutoffUtc)
    );
}

export function createAuthorizationRequest(
  policy: ProcessingPolicyResponse,
  request: RetentionPreviewRequest,
  preview: RetentionPreviewResponse,
  reason: unknown,
  confirmed: unknown,
): CreateRetentionRunRequest | null {
  if (
    !isBlockedPreview(preview, request, policy) ||
    confirmed !== true ||
    typeof reason !== 'string' ||
    reason.length > 1000 ||
    reason.trim().length < 3
  ) {
    return null;
  }

  // This request records blocked authorization evidence.
  // It does not authorize actual data processing.
  return {
    ...request,
    authorizationReason: reason.trim(),
    confirmAuthorization: true,
  };
}

export function isBlockedRun(
  run: RetentionRunResponse,
): boolean {
  if (
    !run ||
    !isPrivacyGuid(run.runId) ||
    !isPolicyVersion(run.policyVersion) ||
    !isRetentionCategory(run.dataCategory) ||
    !isRetentionAction(run.action) ||
    !isMaxRecords(run.maxRecords) ||
    run.status !== 'Blocked' ||
    run.processedCount !== 0 ||
    run.failedCount !== 0 ||
    run.eligibleCount !== null ||
    run.heldCount !== null ||
    run.resultCode !==
      RETENTION_BLOCK_CODES[run.dataCategory] ||
    !isUtcTimestamp(run.cutoffUtc) ||
    !isUtcTimestamp(run.createdAtUtc)
  ) {
    return false;
  }

  if (
    run.startedAtUtc !== null &&
    !isUtcTimestamp(run.startedAtUtc)
  ) {
    return false;
  }

  if (
    run.completedAtUtc !== null &&
    !isUtcTimestamp(run.completedAtUtc)
  ) {
    return false;
  }

  const created = Date.parse(run.createdAtUtc);

  if (
    run.startedAtUtc !== null &&
    Date.parse(run.startedAtUtc) < created
  ) {
    return false;
  }

  if (
    run.completedAtUtc !== null &&
    Date.parse(run.completedAtUtc) < created
  ) {
    return false;
  }

  if (
    run.startedAtUtc !== null &&
    run.completedAtUtc !== null &&
    Date.parse(run.completedAtUtc) <
      Date.parse(run.startedAtUtc)
  ) {
    return false;
  }

  return true;
}

export function matchesBlockedAuthorization(
  run: RetentionRunResponse,
  request: CreateRetentionRunRequest,
  preview: RetentionPreviewResponse,
): boolean {
  return isBlockedRun(run) &&
    matchesRetentionRequest(run, request) &&
    run.action === preview.action;
}

export function retentionBlockMessage(
  code: string | null,
): string {
  switch (code) {
    case 'retention_integration_pending':
      return 'Retention execution integration is pending.';

    case 'employment_termination_evidence_required':
      return 'Employment termination evidence is required.';

    case 'audit_retention_mapping_required':
      return 'Audit retention mapping is required.';

    default:
      return 'Retention execution is unavailable.';
  }
}
