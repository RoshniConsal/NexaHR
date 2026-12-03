import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';
import type {
  CvReviewConfirmationRequest,
  CvReviewConfirmationResponse,
  CvReviewDraftRequest,
  CvReviewDraftResponse,
  CvReviewHistoryQuery,
  CvReviewHistoryResponse,
  CvReviewRevalidationRequest,
  CvReviewRevalidationResponse,
  CvReviewWorkspaceResponse,
  CvStructuredValues,
} from './cv-review.models';

@Injectable({ providedIn: 'root' })
export class CvReviewService {
  private readonly http = inject(HttpClient);

  private reviewUrl(applicationId: string): string {
    return `${API_BASE_URL}/applications/${encodeURIComponent(applicationId)}/cv-review`;
  }

  // API-079
  getWorkspace(applicationId: string): Observable<CvReviewWorkspaceResponse> {
    return this.http.get<CvReviewWorkspaceResponse>(this.reviewUrl(applicationId));
  }

  // API-080
  saveDraft(
    applicationId: string,
    request: CvReviewDraftRequest,
  ): Observable<CvReviewDraftResponse> {
    const { emailResolution, emailReason, phoneResolution, phoneReason } =
      request.duplicateResolution;
    const body: CvReviewDraftRequest = {
      documentId: request.documentId,
      documentVersion: request.documentVersion,
      vacancyRevisionId: request.vacancyRevisionId,
      applicationRowVersion: request.applicationRowVersion,
      expectedReviewVersionId: request.expectedReviewVersionId,
      expectedReviewRowVersion: request.expectedReviewRowVersion,
      expectedExtractionRunId: request.expectedExtractionRunId,
      expectedExtractionRowVersion: request.expectedExtractionRowVersion,
      values: draftValues(request.values),
      duplicateResolution: { emailResolution, emailReason, phoneResolution, phoneReason },
    };
    return this.http.put<CvReviewDraftResponse>(`${this.reviewUrl(applicationId)}/draft`, body);
  }

  // API-081
  confirmReview(
    applicationId: string,
    request: CvReviewConfirmationRequest,
  ): Observable<CvReviewConfirmationResponse> {
    const body: CvReviewConfirmationRequest = {
      documentId: request.documentId,
      documentVersion: request.documentVersion,
      vacancyRevisionId: request.vacancyRevisionId,
      applicationRowVersion: request.applicationRowVersion,
      expectedReviewVersionId: request.expectedReviewVersionId,
      expectedReviewRowVersion: request.expectedReviewRowVersion,
      expectedExtractionRunId: request.expectedExtractionRunId,
      expectedExtractionRowVersion: request.expectedExtractionRowVersion,
    };
    return this.http.post<CvReviewConfirmationResponse>(
      `${this.reviewUrl(applicationId)}/confirmations`,
      body,
    );
  }

  // API-082
  getHistory(
    applicationId: string,
    query: CvReviewHistoryQuery = {},
  ): Observable<CvReviewHistoryResponse> {
    const params = new HttpParams()
      .set('page', query.page ?? 1)
      .set('pageSize', query.pageSize ?? 20);
    return this.http.get<CvReviewHistoryResponse>(`${this.reviewUrl(applicationId)}/history`, {
      params,
    });
  }

  // API-083
  revalidateReview(
    applicationId: string,
    request: CvReviewRevalidationRequest,
  ): Observable<CvReviewRevalidationResponse> {
    const body: CvReviewRevalidationRequest = {
      documentId: request.documentId,
      documentVersion: request.documentVersion,
      currentVacancyRevisionId: request.currentVacancyRevisionId,
      targetVacancyRevisionId: request.targetVacancyRevisionId,
      applicationRowVersion: request.applicationRowVersion,
      expectedReviewVersionId: request.expectedReviewVersionId,
      expectedReviewRowVersion: request.expectedReviewRowVersion,
      expectedExtractionRunId: request.expectedExtractionRunId,
      expectedExtractionRowVersion: request.expectedExtractionRowVersion,
    };
    return this.http.post<CvReviewRevalidationResponse>(
      `${this.reviewUrl(applicationId)}/revalidations`,
      body,
    );
  }
}

// Project the writable schema even when a caller passes an object with extra properties.
function draftValues(values: CvStructuredValues): CvStructuredValues {
  return {
    schemaVersion: values.schemaVersion,
    fullName: values.fullName,
    email: values.email,
    phoneNumber: values.phoneNumber,
    skills: [...values.skills],
    education: values.education.map(
      ({ institution, qualification, fieldOfStudy, startYear, endYear, isOngoing }) => ({
        institution,
        qualification,
        fieldOfStudy,
        startYear,
        endYear,
        isOngoing,
      }),
    ),
    experience: values.experience.map(
      ({
        employer,
        jobTitle,
        startYear,
        startMonth,
        endYear,
        endMonth,
        isCurrent,
        description,
      }) => ({
        employer,
        jobTitle,
        startYear,
        startMonth,
        endYear,
        endMonth,
        isCurrent,
        description,
      }),
    ),
  };
}
