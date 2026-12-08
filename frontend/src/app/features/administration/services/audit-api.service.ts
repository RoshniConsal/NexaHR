import {
  HttpClient,
  HttpParams,
} from '@angular/common/http';

import {
  inject,
  Injectable,
} from '@angular/core';

import {
  defer,
  Observable,
  throwError,
} from 'rxjs';

import {
  API_BASE_URL,
} from '../../../core/config/api.config';

import {
  AuthService,
} from '../../../core/auth/auth.service';

import type {
  AuditAccessRole,
  AuditEventFilters,
  AuditEventQuery,
  AuditEventResponse,
  AuditEventListResponse,
} from '../models/audit.models';

@Injectable({ providedIn: 'root' })
export class AuditApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly baseUrl =
    `${API_BASE_URL}/audit-events`;

  getAuditEvents(
    query: AuditEventQuery = {},
  ): Observable<AuditEventListResponse> {
    return defer(() => {
      const role = this.authorizedRole();

      if (!role) {
        return throwError(() =>
          new Error('Audit access is unavailable.'),
        );
      }

      if (
        role === 'CEO' &&
        this.hasIdentityFilters(query)
      ) {
        return throwError(() =>
          new Error(
            'Identity-based audit filters are not permitted.',
          ),
        );
      }

      let params = this.buildFilterParams(query);

      if (query.page !== undefined) {
        params = params.set('Page', query.page);
      }

      if (query.pageSize !== undefined) {
        params = params.set(
          'PageSize',
          query.pageSize,
        );
      }

      params = params.set('Format', 'json');

      return this.http.get<AuditEventListResponse>(
        this.baseUrl,
        { params },
      );
    });
  }

  getAuditEvent(
    eventId: string,
  ): Observable<AuditEventResponse> {
    return defer(() => {
      if (!this.authorizedRole()) {
        return throwError(() =>
          new Error('Audit access is unavailable.'),
        );
      }

      if (!this.isGuid(eventId)) {
        return throwError(() =>
          new Error('Invalid audit event identifier.'),
        );
      }

      return this.http.get<AuditEventResponse>(
        `${this.baseUrl}/${encodeURIComponent(eventId)}`,
      );
    });
  }

  exportAuditEvents(
    filters: AuditEventFilters = {},
  ): Observable<Blob> {
    return defer(() => {
      if (this.authorizedRole() !== 'HRManager') {
        return throwError(() =>
          new Error('Audit export is not permitted.'),
        );
      }

      const params = this.buildFilterParams(filters)
        .set('Format', 'csv');

      return this.http.get(
        this.baseUrl,
        {
          params,
          responseType: 'blob',
        },
      );
    });
  }

  private authorizedRole(): AuditAccessRole | null {
    const profile = this.auth.profile();

    if (
      !profile ||
      !profile.isActive ||
      !profile.emailConfirmed
    ) {
      return null;
    }

    return profile.role === 'CEO' ||
      profile.role === 'HRManager'
      ? profile.role
      : null;
  }

  private hasIdentityFilters(
    filters: AuditEventFilters,
  ): boolean {
    return Boolean(
      filters.actorUserId?.trim() ||
      filters.entityId?.trim(),
    );
  }

  private buildFilterParams(
    filters: AuditEventFilters,
  ): HttpParams {
    let params = new HttpParams();

    const entries: ReadonlyArray<
      readonly [string, string | undefined]
    > = [
      ['Module', filters.module],
      ['Action', filters.action],
      ['Outcome', filters.outcome],
      ['ActorUserId', filters.actorUserId],
      ['EntityId', filters.entityId],
      ['FromUtc', filters.fromUtc],
      ['ToUtc', filters.toUtc],
    ];

    for (const [key, value] of entries) {
      const normalized = value?.trim();

      if (normalized) {
        params = params.set(key, normalized);
      }
    }

    return params;
  }

  private isGuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(value);
  }
}
