import {
  HttpBackend,
  HttpClient,
  HttpHeaders,
  HttpParams,
} from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  defer,
  switchMap,
  throwError,
  type Observable,
} from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';

import { API_BASE_URL } from '../../../core/config/api.config';

import type {
  AcceptInvitationRequest,
  InvitationAcceptanceResponse,
  InvitationListResponse,
  InvitationOperationResponse,
  InvitationPreviewResponse,
  InvitationQuery,
  InvitationTokenRequest,
  IssueInvitationRequest,
  ReissueInvitationRequest,
  RevokeInvitationRequest,
} from '../models/invitations.models';

@Injectable({ providedIn: 'root' })
export class InvitationsApiService {
  private readonly http = inject(HttpClient);
  private readonly publicHttp =
    new HttpClient(inject(HttpBackend));
  private readonly auth = inject(AuthService);
  private readonly endpoint = `${API_BASE_URL}/invitations`;

  getInvitations(
    query: InvitationQuery = {},
  ): Observable<InvitationListResponse> {
    let params = new HttpParams();

    const search = query.search?.trim();

    if (search) {
      params = params.set('search', search);
    }

    if (query.role) {
      params = params.set('role', query.role);
    }

    if (query.status) {
      params = params.set('status', query.status);
    }

    if (query.page !== undefined) {
      params = params.set('page', query.page);
    }

    if (query.pageSize !== undefined) {
      params = params.set('pageSize', query.pageSize);
    }

    return this.http.get<InvitationListResponse>(
      this.endpoint,
      { params },
    );
  }

  issue(
    request: IssueInvitationRequest,
  ): Observable<InvitationOperationResponse> {
    const body: IssueInvitationRequest = {
      email: request.email.trim(),
      role: request.role,
    };

    return this.http.post<InvitationOperationResponse>(
      this.endpoint,
      body,
    );
  }

  reissue(
    invitationId: string,
    request: ReissueInvitationRequest,
  ): Observable<InvitationOperationResponse> {
    return this.http.post<InvitationOperationResponse>(
      `${this.endpoint}/${encodeURIComponent(invitationId)}/reissues`,
      { reason: request.reason.trim() },
    );
  }

  revoke(
    invitationId: string,
    request: RevokeInvitationRequest,
  ): Observable<InvitationOperationResponse> {
    return this.http.post<InvitationOperationResponse>(
      `${this.endpoint}/${encodeURIComponent(invitationId)}/revocations`,
      { reason: request.reason.trim() },
    );
  }

  preview(
    request: InvitationTokenRequest,
  ): Observable<InvitationPreviewResponse> {
    return this.publicHttp.post<InvitationPreviewResponse>(
      `${this.endpoint}/preview`,
      { token: request.token },
    );
  }

  accept(
    request: AcceptInvitationRequest,
  ): Observable<InvitationAcceptanceResponse> {
    const body: AcceptInvitationRequest = {
      token: request.token,
    };

    if (request.fullName !== undefined) {
      body.fullName = request.fullName?.trim() ?? null;
    }

    if (request.password !== undefined) {
      body.password = request.password;
    }

    if (request.confirmPassword !== undefined) {
      body.confirmPassword = request.confirmPassword;
    }

    // A sign-in-required response is part of this public
    // workflow, not an automatic navigation instruction.
    return defer(() => {
      const identity = this.auth.profile();

      if (!identity) {
        return this.publicHttp.post<InvitationAcceptanceResponse>(
          `${this.endpoint}/accept`,
          body,
        );
      }

      if (!identity.isActive || !identity.emailConfirmed) {
        return throwError(
          () => new Error('A verified account is required.'),
        );
      }

      return this.auth.accessToken().pipe(
        switchMap(token => {
          const current = this.auth.profile();

          if (
            !token ||
            !current ||
            current.userId !== identity.userId ||
            current.role !== identity.role ||
            !current.isActive ||
            !current.emailConfirmed
          ) {
            return throwError(
              () => new Error(
                'Session unavailable. Please sign in again.',
              ),
            );
          }

          return this.publicHttp.post<InvitationAcceptanceResponse>(
            `${this.endpoint}/accept`,
            body,
            {
              headers: new HttpHeaders({
                Authorization: `Bearer ${token}`,
              }),
            },
          );
        }),
      );
    });
  }
}
