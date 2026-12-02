import { HttpBackend, HttpClient, HttpParams } from '@angular/common/http';

import { Injectable, inject } from '@angular/core';

import { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';

import { PublicJobDetails, PublicJobListResponse, PublicJobQuery } from './public-jobs.models';

@Injectable({ providedIn: 'root' })
export class PublicJobsService {
  // These endpoints are explicitly anonymous.
  // Avoid attaching access tokens or triggering
  // authentication refresh for public browsing.
  private readonly http = new HttpClient(inject(HttpBackend));

  private readonly url = `${API_BASE_URL}/jobs`;

  list(query: PublicJobQuery = {}): Observable<PublicJobListResponse> {
    let params = new HttpParams()
      .set('page', query.page ?? 1)
      .set('pageSize', query.pageSize ?? 20);

    const search = query.search?.trim();

    if (search) {
      params = params.set('search', search);
    }

    if (query.departmentId) {
      params = params.set('departmentId', query.departmentId);
    }

    if (query.employmentType) {
      params = params.set('employmentType', query.employmentType);
    }

    if (query.workMode) {
      params = params.set('workMode', query.workMode);
    }

    return this.http.get<PublicJobListResponse>(this.url, { params });
  }

  getDetails(jobId: string): Observable<PublicJobDetails> {
    return this.http.get<PublicJobDetails>(`${this.url}/${encodeURIComponent(jobId)}`);
  }
}
