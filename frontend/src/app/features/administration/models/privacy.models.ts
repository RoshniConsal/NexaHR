/**
 * Privacy Governance API contracts.
 *
 * Source:
 * NexaHR.Application/DTOs/Privacy/PrivacyRequests.cs
 * NexaHR.Application/DTOs/Privacy/PrivacyResponses.cs
 *
 * Backend authorization remains authoritative.
 */

export type RetentionCategory =
  | 'Candidate'
  | 'Employment'
  | 'Audit';

export type RetentionAction =
  | 'Delete'
  | 'Anonymise';

export type LegalHoldScope =
  | 'All'
  | RetentionCategory;

export interface PrivacyOperationResponse<T> {
  readonly success: boolean;
  readonly code: string;
  readonly message: string;
  readonly data: T | null;
}

/** API-154 and API-155 response. */
export interface ProcessingPolicyResponse {
  readonly isConfigured: boolean;
  readonly isRestricted: boolean;
  readonly realDataProcessingEnabled: boolean;

  readonly policyId: string | null;
  readonly version: number | null;

  readonly candidateRetentionDays: number | null;
  readonly employmentRetentionDays: number | null;
  readonly auditRetentionDays: number | null;

  readonly candidateRetentionAction:
    RetentionAction | null;

  readonly employmentRetentionAction:
    RetentionAction | null;

  readonly auditRetentionAction:
    RetentionAction | null;

  readonly processingPurpose: string | null;
  readonly dataCategories: string | null;

  readonly providerName: string | null;
  readonly providerRetention: string | null;
  readonly providerTrainingAllowed: boolean | null;
  readonly providerAccessPolicy: string | null;

  readonly processingLocation: string | null;
  readonly legalHoldPolicy: string | null;

  readonly approvalReference: string | null;
  readonly approvedByUserId: string | null;
  readonly approvedAtUtc: string | null;

  readonly recordedByUserId: string | null;
  readonly createdAtUtc: string | null;
}

/** API-155 request. */
export interface UpdateProcessingPolicyRequest {
  readonly expectedVersion: number;

  readonly candidateRetentionDays: number;
  readonly employmentRetentionDays: number;
  readonly auditRetentionDays: number;

  readonly candidateRetentionAction: RetentionAction;
  readonly employmentRetentionAction: RetentionAction;
  readonly auditRetentionAction: RetentionAction;

  readonly processingPurpose: string;
  readonly dataCategories: string;

  readonly providerName: string;
  readonly providerRetention: string;
  readonly providerTrainingAllowed: boolean;
  readonly providerAccessPolicy: string;

  readonly processingLocation: string;
  readonly legalHoldPolicy: string;

  readonly approvalReference: string;
  readonly approvedByUserId: string;
  readonly approvedAtUtc: string;
}

/** API-156 request. */
export interface RetentionPreviewRequest {
  readonly dataCategory: RetentionCategory;
  readonly policyVersion: number;
  readonly maxRecords: number;
}

/** API-156 response. */
export interface RetentionPreviewResponse {
  readonly policyVersion: number;
  readonly dataCategory: RetentionCategory;
  readonly action: RetentionAction;
  readonly cutoffUtc: string | null;
  readonly maxRecords: number;

  readonly eligibleCount: number | null;
  readonly heldCount: number | null;

  readonly canExecute: boolean;
  readonly status: string;
  readonly blockReason: string | null;
}

/** API-157 request. */
export interface CreateRetentionRunRequest {
  readonly dataCategory: RetentionCategory;
  readonly policyVersion: number;
  readonly maxRecords: number;
  readonly authorizationReason: string;

  // Explicit confirmation is mandatory.
  readonly confirmAuthorization: true;
}

/** API-157 and API-158 response. */
export interface RetentionRunResponse {
  readonly runId: string;
  readonly policyVersion: number;
  readonly dataCategory: RetentionCategory;
  readonly action: RetentionAction;
  readonly status: string;
  readonly maxRecords: number;

  readonly eligibleCount: number | null;
  readonly processedCount: number;
  readonly heldCount: number | null;
  readonly failedCount: number;

  readonly cutoffUtc: string;
  readonly createdAtUtc: string;
  readonly startedAtUtc: string | null;
  readonly completedAtUtc: string | null;
  readonly resultCode: string | null;
}

/** API-159 request. */
export interface UpsertLegalHoldRequest {
  readonly scope: LegalHoldScope;
  readonly reason: string;
  readonly rowVersion: string | null;
}

/** API-160 request. */
export interface ReleaseLegalHoldRequest {
  readonly reason: string;
  readonly rowVersion: string;
}

/** API-159 and API-160 response. */
export interface LegalHoldResponse {
  readonly legalHoldId: string;
  readonly subjectId: string;
  readonly scope: LegalHoldScope;
  readonly isActive: boolean;

  readonly createdAtUtc: string;
  readonly updatedAtUtc: string | null;
  readonly releasedAtUtc: string | null;

  readonly rowVersion: string | null;
}

/**
 * Frontend result for API-157.
 *
 * A blocked authorization request can persist evidence
 * while returning HTTP 409 and success=false.
 *
 * Blocked evidence must never be presented as
 * successful retention execution.
 */
export type RetentionAuthorizationResult =
  | {
      readonly kind: 'accepted';
      readonly run: RetentionRunResponse;
    }
  | {
      readonly kind: 'blocked';
      readonly run: RetentionRunResponse;
      readonly code: 'retention_integration_pending';
    };
