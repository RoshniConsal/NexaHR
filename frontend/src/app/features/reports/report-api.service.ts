import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { API_BASE_URL } from '../../core/config/api.config';
import { ReportPagination, ReportRequest, ReportResponse } from './report.models';

@Injectable({ providedIn: 'root' })
export class ReportApiService {
  private readonly http = inject(HttpClient);

  getReport(request: ReportRequest, pagination: ReportPagination) {
    return this.http.get<ReportResponse>(this.url(request), {
      params: this.filters(request).set('page', pagination.page).set('pageSize', pagination.pageSize),
    });
  }

  exportReport(request: ReportRequest) {
    return this.http.get(this.url(request) + '/export', {
      params: this.filters(request), observe: 'response', responseType: 'blob',
    });
  }

  private url(request: ReportRequest): string {
    return API_BASE_URL + '/reports/' + request.type;
  }

  private filters(request: ReportRequest): HttpParams {
    const { type, filters } = request;
    let params = new HttpParams();
    if (filters.departmentId) params = params.set('departmentId', filters.departmentId);
    if (type !== 'workforce') {
      if (filters.fromDate) params = params.set('fromDate', filters.fromDate);
      if (filters.toDate) params = params.set('toDate', filters.toDate);
    }
    if (type === 'hiring') {
      if (filters.vacancyId) params = params.set('vacancyId', filters.vacancyId);
      if (filters.stage) params = params.set('stage', filters.stage);
    } else if (filters.status) {
      params = params.set('status', filters.status);
    }
    return params;
  }
}
