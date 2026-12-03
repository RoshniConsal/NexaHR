import type { AppRole } from '../../../core/auth/auth.models';

export interface AccountQuery {
  search?: string;
  role?: AppRole;
  isActive?: boolean;
  page?: number;
  pageSize?: number;
}

export interface AccountResponse {
  accountId: string;
  fullName: string;
  email: string;
  role: AppRole;
  isActive: boolean;
  emailConfirmed: boolean;
  hasPrivilegedAccess: boolean;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  deactivatedAtUtc: string | null;
}

export interface AccountListResponse {
  items: AccountResponse[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface ChangeAccountStatusRequest {
  isActive: boolean;
  reason: string;
}

export interface AccountOperationResponse {
  success: boolean;
  code: string;
  message: string;
  account: AccountResponse | null;
}
