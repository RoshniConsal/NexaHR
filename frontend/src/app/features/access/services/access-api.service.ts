import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';
import {
  AuthOperationResponse,
  EmailRequest,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordRequest,
  VerifyEmailRequest,
} from '../models/access.models';

@Injectable({ providedIn: 'root' })
export class AccessApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${API_BASE_URL}/auth`;

  register(request: RegisterRequest): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(
      `${this.baseUrl}/register`,
      request,
    );
  }

  verifyEmail(
    request: VerifyEmailRequest,
  ): Observable<AuthOperationResponse> {
    return this.http.post<AuthOperationResponse>(
      `${this.baseUrl}/verify-email`,
      request,
    );
  }

  resendVerification(
    request: EmailRequest,
  ): Observable<AuthOperationResponse> {
    return this.http.post<AuthOperationResponse>(
      `${this.baseUrl}/resend-verification`,
      request,
    );
  }

  forgotPassword(
    request: EmailRequest,
  ): Observable<AuthOperationResponse> {
    return this.http.post<AuthOperationResponse>(
      `${this.baseUrl}/forgot-password`,
      request,
    );
  }

  resetPassword(
    request: ResetPasswordRequest,
  ): Observable<AuthOperationResponse> {
    return this.http.post<AuthOperationResponse>(
      `${this.baseUrl}/reset-password`,
      request,
    );
  }
}
