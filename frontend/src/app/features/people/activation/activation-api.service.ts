import { HttpBackend, HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, throwError } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';
import {
  ActivateEmployeeRequest,
  ApplicationWorkEmailVerificationResponse,
  ConfirmApplicationWorkEmailVerificationRequest,
  ConfirmApplicationWorkEmailVerificationResponse,
  EmployeeActivationResponse,
  RequestApplicationWorkEmailVerificationRequest,
} from './activation.models';

export function isValidActivationIdempotencyKey(key: string): boolean {
  return typeof key === 'string' && key.length >= 16 && key.length <= 128 && !/[^A-Za-z0-9_.-]/.test(key);
}

@Injectable({ providedIn: 'root' })
export class ActivationApiService {
  private readonly http = inject(HttpClient);
  // The public confirmation contract is anonymous even when a session exists.
  private readonly anonymousHttp = new HttpClient(inject(HttpBackend));

  requestWorkEmailVerification(
    applicationId: string,
    request: RequestApplicationWorkEmailVerificationRequest,
  ): Observable<ApplicationWorkEmailVerificationResponse> {
    return this.http.post<ApplicationWorkEmailVerificationResponse>(
      `${this.applicationUrl(applicationId)}/work-email-verifications`,
      request,
    );
  }

  confirmWorkEmailVerification(
    applicationId: string,
    request: ConfirmApplicationWorkEmailVerificationRequest,
  ): Observable<ConfirmApplicationWorkEmailVerificationResponse> {
    return this.anonymousHttp.post<ConfirmApplicationWorkEmailVerificationResponse>(
      `${this.applicationUrl(applicationId)}/work-email-verifications/confirm`,
      request,
    );
  }

  activate(
    applicationId: string,
    request: ActivateEmployeeRequest,
    idempotencyKey: string,
  ): Observable<EmployeeActivationResponse> {
    if (!isValidActivationIdempotencyKey(idempotencyKey)) {
      return throwError(() => new TypeError('Invalid activation idempotency key.'));
    }

    return this.http.post<EmployeeActivationResponse>(
      `${this.applicationUrl(applicationId)}/activation`,
      request,
      { headers: new HttpHeaders().set('Idempotency-Key', idempotencyKey) },
    );
  }

  private applicationUrl(applicationId: string): string {
    return `${API_BASE_URL}/applications/${encodeURIComponent(applicationId)}`;
  }
}
