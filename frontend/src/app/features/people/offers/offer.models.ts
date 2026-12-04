import type { HttpResponse } from '@angular/common/http';

export type OfferStatus =
  | 'AwaitingResponse' | 'Accepted' | 'Declined' | 'Expired'
  | 'Withdrawn' | 'Superseded' | 'ApplicationWithdrawn';

export type OfferResponseDecision = 'Accept' | 'Decline';

export type OfferLifecycleAction =
  | 'Issued' | 'Accepted' | 'Declined' | 'Expired' | 'Withdrawn'
  | 'Superseded' | 'InvalidatedByApplicationWithdrawal';

export interface OfferListQuery {
  applicationId?: string | null;
  vacancyId?: string | null;
  status?: OfferStatus | null;
  page?: number;
  pageSize?: number;
}

export interface OfferVersionQuery {
  version?: number | null;
}

/** DateOnly fields use YYYY-MM-DD; timestamp fields use ISO 8601. */
export interface OfferListItem {
  offerId: string;
  applicationId: string;
  vacancyId: string;
  currentVersion: number;
  position: string;
  employmentType: string;
  proposedJoiningDate: string;
  status: OfferStatus;
  responseDeadlineUtc: string;
  issuedAtUtc: string;
  isResponseAllowed: boolean;
}

export interface OfferListResponse {
  items: readonly OfferListItem[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface OfferCandidateResponse {
  responseId: string;
  version: number;
  decision: OfferResponseDecision;
  acknowledgedTerms: boolean;
  acknowledgedAtUtc: string;
  respondedAtUtc: string;
}

export interface OfferVersionSummary {
  version: number;
  status: OfferStatus;
  issuedAtUtc: string;
  responseDeadlineUtc: string;
  statusChangedAtUtc: string | null;
}

export interface OfferLifecycleItem {
  sequence: number;
  action: OfferLifecycleAction;
  previousStatus: OfferStatus | null;
  newStatus: OfferStatus;
  createdAtUtc: string;
  actorUserId: string | null;
  actorRole: string | null;
  reason: string | null;
}

export interface OfferHrDetails {
  candidateUserId: string;
  candidateName: string;
  issuedByUserId: string;
  selectionReason: string;
  candidateInterestConfirmation: string | null;
  offerRowVersion: string;
  applicationRowVersion: string;
}

export interface OfferDetailsResponse extends OfferListItem {
  offerVersionId: string;
  vacancyRevisionId: string;
  version: number;
  terms: string;
  statusChangedAtUtc: string | null;
  /** Concurrency token for the selected issued version. */
  rowVersion: string;
  response: OfferCandidateResponse | null;
  versions: readonly OfferVersionSummary[];
  history: readonly OfferLifecycleItem[];
  hrDetails: OfferHrDetails | null;
}

type OfferDeadline =
  | { responseDeadlineUtc: string; responseDeadlineDate?: null }
  | { responseDeadlineUtc?: null; responseDeadlineDate: string };

type OfferIssueFields = OfferDeadline & {
  proposedJoiningDate: string;
  terms: string;
  selectionReason: string;
  applicationRowVersion: string;
};

export type IssueOfferRequest = OfferIssueFields & {
  candidateInterestConfirmation?: string | null;
  offerRowVersion?: null;
};

/** Reissuance uses the same endpoint and requires both additional fields. */
export type ReissueOfferRequest = OfferIssueFields & {
  candidateInterestConfirmation: string;
  offerRowVersion: string;
};

export interface RespondToOfferRequest {
  version: number;
  decision: OfferResponseDecision;
  acknowledgedTerms: true;
  rowVersion: string;
}

export interface WithdrawOfferRequest {
  version: number;
  reason: string;
  rowVersion: string;
}

export interface OfferResponseResult {
  offerId: string;
  version: number;
  status: OfferStatus;
  applicationStage: string;
  response: OfferCandidateResponse;
}

/** API-110 sends attachment bytes with Content-Type and Content-Disposition headers. */
export type OfferDocumentResponse = HttpResponse<Blob>;

/** Controller service failures. Model binding can also return ASP.NET validation problem details. */
export interface OfferOperationError {
  code: string;
  message: string;
}

export interface OfferValidationProblem {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors: Readonly<Record<string, readonly string[]>>;
}
