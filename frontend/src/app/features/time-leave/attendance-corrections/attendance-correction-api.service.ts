import { Injectable, inject } from '@angular/core';
import {
  HttpClient,
  HttpParams,
} from '@angular/common/http';

import {
  API_BASE_URL,
} from '../../../core/config/api.config';

import type {
  CorrectionQuery,
  CorrectionPage,
  CorrectionDetail,
  CreateCorrectionRequest,
  CorrectionDecisionRequest,
} from './attendance-correction.models';

@Injectable({ providedIn: 'root' })
export class AttendanceCorrectionApiService {
  private readonly http = inject(HttpClient);

  private readonly url =
    `${API_BASE_URL}/attendance-corrections`;

  getCorrections(query: CorrectionQuery) {
    let params = new HttpParams();

    for (const [key, value] of Object.entries(query)) {
      if (
        value !== undefined
        && value !== null
        && value !== ''
      ) {
        params = params.set(key, String(value));
      }
    }

    return this.http.get<CorrectionPage>(
      this.url,
      { params },
    );
  }

  createCorrection(request: CreateCorrectionRequest) {
    return this.http.post<CorrectionDetail>(
      this.url,
      request,
    );
  }

  getCorrection(id: string) {
    return this.http.get<CorrectionDetail>(
      `${this.url}/${encodeURIComponent(id)}`,
    );
  }

  decideCorrection(
    id: string,
    request: CorrectionDecisionRequest,
  ) {
    return this.http.post<CorrectionDetail>(
      `${this.url}/${encodeURIComponent(id)}/decisions`,
      request,
    );
  }
}
