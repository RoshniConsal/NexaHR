import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';
import {
  IssueOfferRequest,
  OfferDetailsResponse,
  OfferDocumentResponse,
  OfferListQuery,
  OfferListResponse,
  OfferResponseResult,
  OfferVersionQuery,
  ReissueOfferRequest,
  RespondToOfferRequest,
  WithdrawOfferRequest,
} from './offer.models';

@Injectable({ providedIn: 'root' })
export class OfferApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_BASE_URL}/offers`;

  list(query: OfferListQuery = {}): Observable<OfferListResponse> {
    let params = new HttpParams()
      .set('page', query.page ?? 1)
      .set('pageSize', query.pageSize ?? 20);

    const { applicationId, vacancyId, status } = query;
    for (const [key, value] of Object.entries({ applicationId, vacancyId, status })) {
      if (value != null && value !== '') {
        params = params.set(key, value);
      }
    }

    return this.http.get<OfferListResponse>(this.url, { params });
  }

  issue(
    applicationId: string,
    request: IssueOfferRequest | ReissueOfferRequest,
  ): Observable<OfferDetailsResponse> {
    return this.http.post<OfferDetailsResponse>(
      `${API_BASE_URL}/applications/${encodeURIComponent(applicationId)}/offers`,
      request,
    );
  }

  getDetails(offerId: string, query: OfferVersionQuery = {}): Observable<OfferDetailsResponse> {
    return this.http.get<OfferDetailsResponse>(this.offerUrl(offerId), {
      params: this.versionParams(query),
    });
  }

  respond(offerId: string, request: RespondToOfferRequest): Observable<OfferResponseResult> {
    return this.http.post<OfferResponseResult>(`${this.offerUrl(offerId)}/responses`, request);
  }

  withdraw(offerId: string, request: WithdrawOfferRequest): Observable<OfferDetailsResponse> {
    return this.http.post<OfferDetailsResponse>(`${this.offerUrl(offerId)}/withdrawals`, request);
  }

  downloadDocument(offerId: string, query: OfferVersionQuery = {}): Observable<OfferDocumentResponse> {
    return this.http.get(`${this.offerUrl(offerId)}/document`, {
      params: this.versionParams(query),
      observe: 'response',
      responseType: 'blob',
    });
  }

  private offerUrl(offerId: string): string {
    return `${this.url}/${encodeURIComponent(offerId)}`;
  }

  private versionParams({ version }: OfferVersionQuery): HttpParams {
    const params = new HttpParams();
    return version == null ? params : params.set('version', version);
  }
}
