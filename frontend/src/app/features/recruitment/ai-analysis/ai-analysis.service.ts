import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';
import type {
  AiAnalysisResponse,
  AiInputResponse,
  StartAiAnalysisRequest,
} from './ai-analysis.models';
import {
  analysis,
  BAD_AI_RESPONSE,
  configuration,
  inputResponse,
  metadataOnly,
  unwrap,
} from './ai-analysis.validation';

@Injectable({ providedIn: 'root' })
export class AiAnalysisService {
  private readonly http = inject(HttpClient);

  configuration() {
    return this.http
      .get<unknown>(`${API_BASE_URL}/ai/configuration-status`)
      .pipe(map((value) => unwrap(value, configuration)));
  }

  preparedInput(applicationId: string) {
    return this.http
      .get<unknown>(`${this.applicationUrl(applicationId)}/ai-input`)
      .pipe(
        map((value) =>
          unwrap(value, (data): data is AiInputResponse => inputResponse(data, applicationId)),
        ),
      );
  }

  start(applicationId: string, request: StartAiAnalysisRequest) {
    const {
      documentId,
      vacancyRevisionId,
      cvReviewVersionId,
      cvMatchRunId,
      processingPolicyId,
      applicationConsentId,
      inputSha256Hash,
      provider,
      model,
      modelDigest,
      promptVersion,
      inputSchemaVersion,
      outputSchemaVersion,
    } = request;
    const body = {
      documentId,
      vacancyRevisionId,
      cvReviewVersionId,
      cvMatchRunId,
      processingPolicyId,
      applicationConsentId,
      inputSha256Hash,
      provider,
      model,
      modelDigest,
      promptVersion,
      inputSchemaVersion,
      outputSchemaVersion,
    };
    return this.http
      .post<unknown>(`${this.applicationUrl(applicationId)}/analyses`, body, {
        observe: 'response',
      })
      .pipe(
        map((response) => {
          if (response.status !== 202) throw BAD_AI_RESPONSE;
          const accepted = unwrap(response.body, (data): data is AiAnalysisResponse =>
            analysis(data, applicationId),
          );
          if (
            accepted.status !== 'Queued' ||
            accepted.isStale ||
            accepted.attemptCount !== 0 ||
            accepted.startedAtUtc !== null ||
            accepted.completedAtUtc !== null ||
            accepted.failureCode !== null ||
            !metadataOnly(accepted)
          )
            throw BAD_AI_RESPONSE;
          return accepted;
        }),
      );
  }

  history(applicationId: string) {
    return this.http
      .get<unknown>(`${this.applicationUrl(applicationId)}/analyses`)
      .pipe(
        map((value) =>
          unwrap(
            value,
            (data): data is readonly AiAnalysisResponse[] =>
              Array.isArray(data) &&
              data.every(
                (entry: unknown, index) =>
                  analysis(entry, applicationId) &&
                  metadataOnly(entry) &&
                  (index === 0 || data[index - 1].version > entry.version),
              ) &&
              new Set(data.map((entry) => entry.id.toLowerCase())).size === data.length,
          ),
        ),
      );
  }

  details(applicationId: string, analysisId: string) {
    return this.http
      .get<unknown>(`${API_BASE_URL}/analyses/${encodeURIComponent(analysisId)}`)
      .pipe(
        map((value) =>
          unwrap(value, (data): data is AiAnalysisResponse =>
            analysis(data, applicationId, analysisId),
          ),
        ),
      );
  }

  private applicationUrl(applicationId: string): string {
    return `${API_BASE_URL}/applications/${encodeURIComponent(applicationId)}`;
  }
}
