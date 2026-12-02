import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';

import {
  ApplicationQuery,
  ApplicationListResponse,
  ApplicationDetails,
  ApplicationTimelineResponse,
  SubmitApplicationRequest,
  ApplicationOperationResponse,
  ApplicationStageTransitionRequest,
  ApplicationStageChangeResponse,
  ApplicationWithdrawalRequest,
  ApplicationAiConsentRequest,
  ApplicationAiConsentUpdateResponse,
} from './application.models';

@Injectable({ providedIn: 'root' })
export class ApplicationService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_BASE_URL}/applications`;

  private applicationUrl(applicationId: string): string {
    return `${this.url}/${encodeURIComponent(applicationId)}`;
  }

  // API-072
  list(query: ApplicationQuery = {}): Observable<ApplicationListResponse> {
    let params = new HttpParams()
      .set('page', query.page ?? 1)
      .set('pageSize', query.pageSize ?? 20);

    if (query.vacancyId) {
      params = params.set('vacancyId', query.vacancyId);
    }

    if (query.stage?.trim()) {
      params = params.set('stage', query.stage.trim());
    }

    if (query.search?.trim()) {
      params = params.set('search', query.search.trim());
    }

    return this.http.get<ApplicationListResponse>(this.url, { params });
  }

  // API-073
  submit(request: SubmitApplicationRequest): Observable<ApplicationOperationResponse> {
    return this.http.post<ApplicationOperationResponse>(this.url, request);
  }

  // API-074
  getDetails(applicationId: string): Observable<ApplicationDetails> {
    return this.http.get<ApplicationDetails>(this.applicationUrl(applicationId));
  }

  // API-075
  getTimeline(applicationId: string): Observable<ApplicationTimelineResponse> {
    return this.http.get<ApplicationTimelineResponse>(
      `${this.applicationUrl(applicationId)}/timeline`,
    );
  }

  // API-076
  transitionStage(
    applicationId: string,
    request: ApplicationStageTransitionRequest,
  ): Observable<ApplicationStageChangeResponse> {
    return this.http.post<ApplicationStageChangeResponse>(
      `${this.applicationUrl(applicationId)}/stage-transitions`,
      request,
    );
  }

  // API-077
  withdraw(
    applicationId: string,
    request: ApplicationWithdrawalRequest,
  ): Observable<ApplicationStageChangeResponse> {
    return this.http.post<ApplicationStageChangeResponse>(
      `${this.applicationUrl(applicationId)}/withdrawals`,
      request,
    );
  }

  // API-078
  updateAiConsent(
    applicationId: string,
    request: ApplicationAiConsentRequest,
  ): Observable<ApplicationAiConsentUpdateResponse> {
    return this.http.put<ApplicationAiConsentUpdateResponse>(
      `${this.applicationUrl(applicationId)}/ai-consent`,
      request,
    );
  }
}
