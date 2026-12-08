import type { AppRole } from '../../../core/auth/auth.models';

export const INVITATION_STATUSES = [
  'Pending',
  'Accepted',
  'Expired',
  'Revoked',
] as const;

export type InvitationStatus =
  typeof INVITATION_STATUSES[number];

export interface InvitationQuery {
  search?: string;
  role?: AppRole;
  status?: InvitationStatus;
  page?: number;
  pageSize?: number;
}

export interface IssueInvitationRequest {
  email: string;
  role: AppRole;
}

export interface ReissueInvitationRequest {
  reason: string;
}

export interface RevokeInvitationRequest {
  reason: string;
}

export interface InvitationTokenRequest {
  token: string;
}

export interface AcceptInvitationRequest {
  token: string;
  fullName?: string | null;
  password?: string | null;
  confirmPassword?: string | null;
}

export interface InvitationResponse {
  invitationId: string;
  email: string;
  role: AppRole;
  status: InvitationStatus;
  issuedByUserId: string;
  createdAtUtc: string;
  expiresAtUtc: string;
  acceptedAtUtc: string | null;
  acceptedByUserId: string | null;
  revokedAtUtc: string | null;
  revokedByUserId: string | null;
  revocationReason: string | null;
  reissuedFromInvitationId: string | null;
}

export interface InvitationListResponse {
  items: InvitationResponse[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface InvitationPreviewResponse {
  isValid: boolean;
  message: string;
  maskedEmail: string | null;
  role: AppRole | null;
  expiresAtUtc: string | null;
}

export interface InvitationOperationResponse {
  success: boolean;
  code: string;
  message: string;
  emailQueued: boolean;
  invitation: InvitationResponse | null;
}

export interface InvitationAcceptanceResponse {
  success: boolean;
  code: string;
  message: string;
  userId: string | null;
  invitationId: string | null;
  role: AppRole | null;
  acceptedAtUtc: string | null;
}
