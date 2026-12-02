import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';

import type {
  AccountListResponse,
  AccountOperationResponse,
  AccountQuery,
  AccountResponse,
  ChangeAccountStatusRequest,
} from '../models/accounts.models';

@Injectable({ providedIn: 'root' })
export class AccountsApiService {
  private readonly http = inject(HttpClient);
  private readonly endpoint = `${API_BASE_URL}/accounts`;

  getAccounts(
    query: AccountQuery = {},
  ): Observable<AccountListResponse> {
    let params = new HttpParams();

    const search = query.search?.trim();

    if (search) {
      params = params.set('search', search);
    }

    if (query.role) {
      params = params.set('role', query.role);
    }

    if (query.isActive !== undefined) {
      params = params.set('isActive', query.isActive);
    }

    if (query.page !== undefined) {
      params = params.set('page', query.page);
    }

    if (query.pageSize !== undefined) {
      params = params.set('pageSize', query.pageSize);
    }

    return this.http.get<AccountListResponse>(
      this.endpoint,
      { params },
    );
  }

  getAccount(
    accountId: string,
  ): Observable<AccountResponse> {
    return this.http.get<AccountResponse>(
      `${this.endpoint}/${encodeURIComponent(accountId)}`,
    );
  }

  changeStatus(
    accountId: string,
    request: ChangeAccountStatusRequest,
  ): Observable<AccountOperationResponse> {
    const body: ChangeAccountStatusRequest = {
      isActive: request.isActive,
      reason: request.reason.trim(),
    };

    return this.http.post<AccountOperationResponse>(
      `${this.endpoint}/${encodeURIComponent(accountId)}/status-changes`,
      body,
    );
  }
}
