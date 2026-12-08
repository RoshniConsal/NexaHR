import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';
import type { PublishSkillCatalogueRequest } from './matching.models';
import {
  catalogueResponse,
  INVALID_RESPONSE,
  matchHistory,
  matchResult,
} from './matching.validation';

@Injectable({ providedIn: 'root' })
export class MatchingService {
  private readonly http = inject(HttpClient);

  private matchesUrl(applicationId: string): string {
    return `${API_BASE_URL}/applications/${encodeURIComponent(applicationId)}/matches`;
  }

  generate(applicationId: string) {
    return this.http
      .post<unknown>(this.matchesUrl(applicationId), null, { observe: 'response' })
      .pipe(
        map((response) => {
          if (response.status !== 201) throw INVALID_RESPONSE;
          return matchResult(response.body, undefined, applicationId);
        }),
      );
  }

  history(applicationId: string) {
    return this.http
      .get<unknown>(this.matchesUrl(applicationId))
      .pipe(map((value) => matchHistory(value, applicationId)));
  }

  result(matchId: string, applicationId: string) {
    return this.http
      .get<unknown>(`${API_BASE_URL}/matches/${encodeURIComponent(matchId)}`)
      .pipe(map((value) => matchResult(value, matchId, applicationId)));
  }
}

@Injectable({ providedIn: 'root' })
export class SkillCatalogueService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_BASE_URL}/skill-catalogue`;

  current() {
    return this.http.get<unknown>(this.url).pipe(map(catalogueResponse));
  }

  publish(request: PublishSkillCatalogueRequest) {
    const { expectedVersion, reviewReason, entries } = request;
    const body = {
      expectedVersion,
      reviewReason,
      entries: entries.map(({ canonicalName, synonyms }) => ({ canonicalName, synonyms })),
    };
    return this.http.put<unknown>(this.url, body).pipe(map(catalogueResponse));
  }
}
