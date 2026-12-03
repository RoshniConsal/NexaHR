import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';
import type { CvExtractionResponse } from './cv-extraction.models';

@Injectable({ providedIn: 'root' })
export class CvExtractionService {
  private readonly http = inject(HttpClient);

  private extractionsUrl(applicationId: string): string {
    return `${API_BASE_URL}/applications/${encodeURIComponent(applicationId)}/extractions`;
  }

  // API-084
  queueExtraction(applicationId: string): Observable<CvExtractionResponse> {
    return this.http.post<CvExtractionResponse>(this.extractionsUrl(applicationId), null);
  }

  // API-085
  listRuns(applicationId: string): Observable<readonly CvExtractionResponse[]> {
    return this.http.get<readonly CvExtractionResponse[]>(this.extractionsUrl(applicationId));
  }

  // API-086
  getResult(runId: string): Observable<CvExtractionResponse> {
    return this.http.get<CvExtractionResponse>(
      `${API_BASE_URL}/extractions/${encodeURIComponent(runId)}`,
    );
  }
}
