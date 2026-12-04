import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_BASE_URL } from '../../../core/config/api.config';
import {
  PolicyAcknowledgement, PolicyDetails, PolicyDraft, PolicyDraftUpdate, PolicyPage,
  PolicyPublication, PolicyQuery, PolicyResult, PolicyVersion,
} from './policy.models';

@Injectable({ providedIn: 'root' })
export class PolicyApiService {
  private readonly http = inject(HttpClient);
  private readonly base = API_BASE_URL + '/policies';

  list(query: PolicyQuery = {}) {
    let params = new HttpParams().set('page', query.page ?? 1).set('pageSize', query.pageSize ?? 20);
    const search = query.search?.trim();
    if (search) params = params.set('search', search);
    return this.http.get<PolicyResult<PolicyPage>>(this.base, { params });
  }

  create(request: PolicyDraft) {
    return this.http.post<PolicyResult<PolicyDetails>>(this.base, request);
  }

  details(policyId: string) {
    return this.http.get<PolicyResult<PolicyDetails>>(this.url(policyId));
  }

  updateDraft(policyId: string, request: PolicyDraftUpdate) {
    return this.http.put<PolicyResult<PolicyDetails>>(this.url(policyId) + '/draft', request);
  }

  publish(policyId: string, request: PolicyPublication) {
    return this.http.post<PolicyResult<PolicyVersion>>(this.url(policyId) + '/publications', request);
  }

  openVersion(policyId: string, version: number) {
    return this.http.get<PolicyResult<PolicyVersion>>(this.url(policyId) + '/versions/' + version);
  }

  acknowledge(policyId: string, version: number) {
    return this.http.post<PolicyResult<PolicyAcknowledgement>>(
      this.url(policyId) + '/versions/' + version + '/acknowledgements', null,
    );
  }

  private url(policyId: string): string {
    return this.base + '/' + encodeURIComponent(policyId);
  }
}
