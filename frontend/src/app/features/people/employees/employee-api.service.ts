import { HttpBackend, HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api.config';
import {
  ConfirmWorkEmailVerification, EmployeeDetailsResponse, EmployeeDirectoryQuery, EmployeeDirectoryResponse,
  EmployeeOperationResult, EmployeePageQuery, EmployeeProjection, EmploymentHistoryResponse,
  RequestWorkEmailVerification, UpdateEmployeeRequest, WorkEmailVerificationResponse,
} from './employee.models';

@Injectable({ providedIn: 'root' })
export class EmployeeApiService {
  private readonly http = inject(HttpClient);
  private readonly anonymous = new HttpClient(inject(HttpBackend));
  private readonly base = `${API_BASE_URL}/employees`;

  list(query: EmployeeDirectoryQuery = {}): Observable<EmployeeOperationResult<EmployeeDirectoryResponse>> {
    let params = this.pageParams(query);
    const search = query.search?.trim();
    if (search) params = params.set('search', search);
    if (query.departmentId) params = params.set('departmentId', query.departmentId);
    if (query.isActive != null) params = params.set('isActive', query.isActive);
    return this.http.get<EmployeeOperationResult<EmployeeDirectoryResponse>>(this.base, { params });
  }

  getDetails(employeeId: string): Observable<EmployeeOperationResult<EmployeeProjection>> {
    return this.http.get<EmployeeOperationResult<EmployeeProjection>>(this.url(employeeId));
  }

  update(employeeId: string, request: UpdateEmployeeRequest): Observable<EmployeeOperationResult<EmployeeDetailsResponse>> {
    return this.http.patch<EmployeeOperationResult<EmployeeDetailsResponse>>(this.url(employeeId), request);
  }

  requestWorkEmailVerification(
    employeeId: string, request: RequestWorkEmailVerification,
  ): Observable<EmployeeOperationResult<WorkEmailVerificationResponse>> {
    return this.http.post<EmployeeOperationResult<WorkEmailVerificationResponse>>(
      this.url(employeeId) + '/work-email-verifications', request,
    );
  }

  confirmWorkEmailVerification(request: ConfirmWorkEmailVerification): Observable<EmployeeOperationResult<boolean>> {
    return this.anonymous.post<EmployeeOperationResult<boolean>>(this.base + '/work-email-verifications/confirm', request);
  }

  getEmploymentHistory(
    employeeId: string, query: EmployeePageQuery = {},
  ): Observable<EmployeeOperationResult<EmploymentHistoryResponse>> {
    return this.http.get<EmployeeOperationResult<EmploymentHistoryResponse>>(
      this.url(employeeId) + '/employment-history', { params: this.pageParams(query) },
    );
  }

  private url(employeeId: string): string {
    return `${this.base}/${encodeURIComponent(employeeId)}`;
  }

  private pageParams(query: EmployeePageQuery): HttpParams {
    return new HttpParams().set('page', query.page ?? 1).set('pageSize', query.pageSize ?? 20);
  }
}
