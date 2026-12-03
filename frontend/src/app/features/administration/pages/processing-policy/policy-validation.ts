import type {
  ProcessingPolicyResponse,
  RetentionAction,
  UpdateProcessingPolicyRequest,
} from '../../models/privacy.models';

export const POLICY_TEXT_LIMITS = {
  processingPurpose: 2000,
  dataCategories: 2000,
  providerName: 200,
  providerRetention: 1000,
  providerAccessPolicy: 2000,
  processingLocation: 500,
  legalHoldPolicy: 2000,
  approvalReference: 500,
} as const;

export type PolicyTextField =
  keyof typeof POLICY_TEXT_LIMITS;

export interface PolicyDraft {
  candidateRetentionDays: number | null;
  employmentRetentionDays: number | null;
  auditRetentionDays: number | null;

  candidateRetentionAction: RetentionAction | '';
  employmentRetentionAction: RetentionAction | '';
  auditRetentionAction: RetentionAction | '';

  processingPurpose: string;
  dataCategories: string;

  providerName: string;
  providerRetention: string;
  providerTrainingAllowed: boolean | null;
  providerAccessPolicy: string;

  processingLocation: string;
  legalHoldPolicy: string;

  approvalReference: string;
  approvedByUserId: string;
  approvedAtUtc: string;
}

export type PolicyValidationResult =
  | {
      readonly valid: true;
      readonly request: UpdateProcessingPolicyRequest;
    }
  | {
      readonly valid: false;
      readonly message: string;
    };

export function isPrivacyGuid(
  value: unknown,
): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(value) &&
    value !== '00000000-0000-0000-0000-000000000000';
}

export function isRetentionDays(
  value: unknown,
): value is number {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 36500;
}

export function isRetentionAction(
  value: unknown,
): value is RetentionAction {
  return value === 'Delete' ||
    value === 'Anonymise';
}

export function isUtcTimestamp(
  value: unknown,
): value is string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?Z$/
      .test(value) ||
    value.startsWith('0000')
  ) {
    return false;
  }

  const date = new Date(value);

  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 19) ===
      value.slice(0, 19);
}

export function emptyPolicyDraft(): PolicyDraft {
  return {
    candidateRetentionDays: null,
    employmentRetentionDays: null,
    auditRetentionDays: null,

    candidateRetentionAction: '',
    employmentRetentionAction: '',
    auditRetentionAction: '',

    processingPurpose: '',
    dataCategories: '',

    providerName: '',
    providerRetention: '',
    providerTrainingAllowed: null,
    providerAccessPolicy: '',

    processingLocation: '',
    legalHoldPolicy: '',

    approvalReference: '',
    approvedByUserId: '',
    approvedAtUtc: '',
  };
}

export function policyToDraft(
  policy: ProcessingPolicyResponse,
): PolicyDraft {
  if (
    policy.isRestricted ||
    !policy.isConfigured
  ) {
    return emptyPolicyDraft();
  }

  return {
    candidateRetentionDays:
      policy.candidateRetentionDays,

    employmentRetentionDays:
      policy.employmentRetentionDays,

    auditRetentionDays:
      policy.auditRetentionDays,

    candidateRetentionAction:
      policy.candidateRetentionAction ?? '',

    employmentRetentionAction:
      policy.employmentRetentionAction ?? '',

    auditRetentionAction:
      policy.auditRetentionAction ?? '',

    processingPurpose:
      policy.processingPurpose ?? '',

    dataCategories:
      policy.dataCategories ?? '',

    providerName:
      policy.providerName ?? '',

    providerRetention:
      policy.providerRetention ?? '',

    providerTrainingAllowed:
      policy.providerTrainingAllowed,

    providerAccessPolicy:
      policy.providerAccessPolicy ?? '',

    processingLocation:
      policy.processingLocation ?? '',

    legalHoldPolicy:
      policy.legalHoldPolicy ?? '',

    // Require explicit approval evidence for a new version.
    approvalReference: '',
    approvedByUserId: '',
    approvedAtUtc: '',
  };
}

export function validatePolicyDraft(
  draft: PolicyDraft,
  expectedVersion: number,
): PolicyValidationResult {
  const invalid = (
    message: string,
  ): PolicyValidationResult => ({
    valid: false,
    message,
  });

  if (
    !Number.isInteger(expectedVersion) ||
    expectedVersion < 0 ||
    expectedVersion >= 2147483647
  ) {
    return invalid(
      'Reload the current processing policy.',
    );
  }

  const {
    candidateRetentionDays,
    employmentRetentionDays,
    auditRetentionDays,
    candidateRetentionAction,
    employmentRetentionAction,
    auditRetentionAction,
    providerTrainingAllowed,
  } = draft;

  if (
    !isRetentionDays(candidateRetentionDays) ||
    !isRetentionDays(employmentRetentionDays) ||
    !isRetentionDays(auditRetentionDays)
  ) {
    return invalid(
      'Retention days must be whole numbers between 1 and 36,500.',
    );
  }

  if (
    !isRetentionAction(candidateRetentionAction) ||
    !isRetentionAction(employmentRetentionAction) ||
    !isRetentionAction(auditRetentionAction)
  ) {
    return invalid(
      'Select a retention action for every category.',
    );
  }

  if (
    typeof providerTrainingAllowed !== 'boolean'
  ) {
    return invalid(
      'Specify whether provider training is allowed.',
    );
  }

  for (const key of Object.keys(
    POLICY_TEXT_LIMITS,
  ) as PolicyTextField[]) {
    const value = draft[key];

    if (
      typeof value !== 'string' ||
      !value.trim() ||
      value.length > POLICY_TEXT_LIMITS[key]
    ) {
      return invalid(
        `${key} is required and must not exceed ` +
        `${POLICY_TEXT_LIMITS[key]} characters.`,
      );
    }
  }

  const approvedByUserId =
    draft.approvedByUserId.trim();

  if (!isPrivacyGuid(approvedByUserId)) {
    return invalid(
      'Enter a valid approving user identifier.',
    );
  }

  const rawDate = draft.approvedAtUtc.trim();

  const approvedAtUtc =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawDate)
      ? `${rawDate}:00Z`
      : rawDate;

  if (!isUtcTimestamp(approvedAtUtc)) {
    return invalid(
      'Enter a valid UTC approval date and time.',
    );
  }

  if (Date.parse(approvedAtUtc) > Date.now()) {
    return invalid(
      'Approval date cannot be in the future.',
    );
  }

  return {
    valid: true,
    request: {
      expectedVersion,

      candidateRetentionDays,
      employmentRetentionDays,
      auditRetentionDays,

      candidateRetentionAction,
      employmentRetentionAction,
      auditRetentionAction,

      processingPurpose:
        draft.processingPurpose.trim(),

      dataCategories:
        draft.dataCategories.trim(),

      providerName:
        draft.providerName.trim(),

      providerRetention:
        draft.providerRetention.trim(),

      providerTrainingAllowed,

      providerAccessPolicy:
        draft.providerAccessPolicy.trim(),

      processingLocation:
        draft.processingLocation.trim(),

      legalHoldPolicy:
        draft.legalHoldPolicy.trim(),

      approvalReference:
        draft.approvalReference.trim(),

      approvedByUserId,
      approvedAtUtc,
    },
  };
}
