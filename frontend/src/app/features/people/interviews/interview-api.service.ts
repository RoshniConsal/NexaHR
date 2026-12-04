import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';
import {
  CancelInterviewRequest,
  CompleteInterviewRequest,
  InterviewDetailsResponse,
  InterviewHistoryResponse,
  InterviewListQuery,
  InterviewListResponse,
  InterviewOperationResult,
  RescheduleInterviewRequest,
  SaveInterviewFeedbackRequest,
  ScheduleInterviewRequest,
} from './interview.models';

@Injectable({ providedIn: 'root' })
export class InterviewApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_BASE_URL}/interviews`;

  list(query: InterviewListQuery = {}): Observable<InterviewOperationResult<InterviewListResponse>> {
    let params = new HttpParams()
      .set('page', query.page ?? 1)
      .set('pageSize', query.pageSize ?? 20);

    const { applicationId, vacancyId, status, fromUtc, toUtc } = query;
    for (const [key, value] of Object.entries({ applicationId, vacancyId, status, fromUtc, toUtc })) {
      if (value != null && value !== '') {
        params = params.set(key, value);
      }
    }

    return this.http.get<InterviewOperationResult<InterviewListResponse>>(this.url, { params });
  }

  schedule(
    applicationId: string,
    request: ScheduleInterviewRequest,
  ): Observable<InterviewOperationResult<InterviewDetailsResponse>> {
    return this.http.post<InterviewOperationResult<InterviewDetailsResponse>>(
      `${API_BASE_URL}/applications/${encodeURIComponent(applicationId)}/interviews`,
      request,
    );
  }

  getDetails(interviewId: string): Observable<InterviewOperationResult<InterviewDetailsResponse>> {
    return this.http.get<InterviewOperationResult<InterviewDetailsResponse>>(this.interviewUrl(interviewId));
  }

  reschedule(
    interviewId: string,
    request: RescheduleInterviewRequest,
  ): Observable<InterviewOperationResult<InterviewDetailsResponse>> {
    return this.http.post<InterviewOperationResult<InterviewDetailsResponse>>(
      `${this.interviewUrl(interviewId)}/reschedules`,
      request,
    );
  }

  cancel(
    interviewId: string,
    request: CancelInterviewRequest,
  ): Observable<InterviewOperationResult<InterviewDetailsResponse>> {
    return this.http.post<InterviewOperationResult<InterviewDetailsResponse>>(
      `${this.interviewUrl(interviewId)}/cancellations`,
      request,
    );
  }

  saveFeedback(
    interviewId: string,
    request: SaveInterviewFeedbackRequest,
  ): Observable<InterviewOperationResult<InterviewDetailsResponse>> {
    return this.http.put<InterviewOperationResult<InterviewDetailsResponse>>(
      `${this.interviewUrl(interviewId)}/feedback`,
      request,
    );
  }

  complete(
    interviewId: string,
    request: CompleteInterviewRequest,
  ): Observable<InterviewOperationResult<InterviewDetailsResponse>> {
    return this.http.post<InterviewOperationResult<InterviewDetailsResponse>>(
      `${this.interviewUrl(interviewId)}/completion`,
      request,
    );
  }

  getHistory(interviewId: string): Observable<InterviewOperationResult<InterviewHistoryResponse>> {
    return this.http.get<InterviewOperationResult<InterviewHistoryResponse>>(
      `${this.interviewUrl(interviewId)}/history`,
    );
  }

  private interviewUrl(interviewId: string): string {
    return `${this.url}/${encodeURIComponent(interviewId)}`;
  }
}
