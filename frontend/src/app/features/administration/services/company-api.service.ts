import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';

import type {
  CompanySettingsOperationResponse,
  CompanySettingsResponse,
  SupportContactResponse,
  UpdateCompanySettingsRequest,
} from '../models/company.models';

@Injectable({ providedIn: 'root' })
export class CompanyApiService {
  private readonly http = inject(HttpClient);
  private readonly endpoint = `${API_BASE_URL}/company`;

  // API-020
  getSettings(): Observable<CompanySettingsResponse> {
    return this.http.get<CompanySettingsResponse>(
      `${this.endpoint}/settings`,
    );
  }

  // API-021
  updateSettings(
    request: UpdateCompanySettingsRequest,
  ): Observable<CompanySettingsOperationResponse> {
    const body: UpdateCompanySettingsRequest = {
      companyName: request.companyName.trim(),
      supportEmail: request.supportEmail?.trim() || null,
      supportPhone: request.supportPhone?.trim() || null,
      rowVersion: request.rowVersion ?? null,
    };

    return this.http.put<CompanySettingsOperationResponse>(
      `${this.endpoint}/settings`,
      body,
    );
  }

  // API-022
  getSupportContact(): Observable<SupportContactResponse> {
    return this.http.get<SupportContactResponse>(
      `${this.endpoint}/support-contact`,
    );
  }
}
