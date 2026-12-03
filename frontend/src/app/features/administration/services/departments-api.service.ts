import {
  HttpClient,
  HttpParams,
} from '@angular/common/http';

import { inject, Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';

import type {
  ArchiveDepartmentRequest,
  CreateDepartmentRequest,
  DepartmentListResponse,
  DepartmentOperationResponse,
  DepartmentQuery,
  UpdateDepartmentRequest,
} from '../models/departments.models';

@Injectable({ providedIn: 'root' })
export class DepartmentsApiService {
  private readonly http = inject(HttpClient);
  private readonly endpoint = `${API_BASE_URL}/departments`;

  // API-023
  getDepartments(
    query: DepartmentQuery = {},
  ): Observable<DepartmentListResponse> {
    let params = new HttpParams();

    const search = query.search?.trim();

    if (search) {
      params = params.set('search', search);
    }

    if (query.includeArchived !== undefined) {
      params = params.set(
        'includeArchived',
        query.includeArchived,
      );
    }

    if (query.page !== undefined) {
      params = params.set('page', query.page);
    }

    if (query.pageSize !== undefined) {
      params = params.set('pageSize', query.pageSize);
    }

    return this.http.get<DepartmentListResponse>(
      this.endpoint,
      { params },
    );
  }

  // API-024
  createDepartment(
    request: CreateDepartmentRequest,
  ): Observable<DepartmentOperationResponse> {
    const body: CreateDepartmentRequest = {
      name: request.name.trim(),
    };

    if (request.description !== undefined) {
      body.description =
        request.description?.trim() || null;
    }

    return this.http.post<DepartmentOperationResponse>(
      this.endpoint,
      body,
    );
  }

  // API-025
  updateDepartment(
    departmentId: string,
    request: UpdateDepartmentRequest,
  ): Observable<DepartmentOperationResponse> {
    const body: UpdateDepartmentRequest = {
      rowVersion: request.rowVersion,
    };

    if (request.name !== undefined) {
      body.name = request.name?.trim() ?? null;
    }

    if (request.description !== undefined) {
      body.description =
        request.description?.trim() ?? null;
    }

    if (request.clearDescription !== undefined) {
      body.clearDescription = request.clearDescription;
    }

    return this.http.patch<DepartmentOperationResponse>(
      `${this.endpoint}/${encodeURIComponent(departmentId)}`,
      body,
    );
  }

  // API-026
  archiveDepartment(
    departmentId: string,
    request: ArchiveDepartmentRequest,
  ): Observable<DepartmentOperationResponse> {
    const body: ArchiveDepartmentRequest = {
      reason: request.reason.trim(),
      rowVersion: request.rowVersion,
    };

    return this.http.post<DepartmentOperationResponse>(
      `${this.endpoint}/${encodeURIComponent(departmentId)}/archive`,
      body,
    );
  }
}
