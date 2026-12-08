import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { tap } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api.config';

import type {
  CloseVacancyRequest,
  CloseVacancyResponse,
  CreateVacancyRequest,
  CreateVacancyResponse,
  DecideVacancyRequest,
  DecideVacancyResponse,
  DepartmentLookupItem,
  PagedResponse,
  PublishVacancyResponse,
  SubmitVacancyResponse,
  UpdateVacancyRequest,
  UpdateVacancyResponse,
  VacancyDetails,
  VacancyListItem,
  VacancyOperation,
  VacancyQuery,
  VacancyRevisionHistory,
  VacancyRevisionToken,
} from './vacancy.models';

function validateCriteria(criteria: VacancyDetails['criteria']): void {
  if (!Array.isArray(criteria) || criteria.some((criterion) =>
    !criterion || typeof criterion.criterionId !== 'string' ||
    typeof criterion.kind !== 'string' || typeof criterion.label !== 'string' ||
    !Number.isFinite(criterion.weight)
  )) {
    throw new Error('Invalid vacancy criteria response.');
  }
}

@Injectable({ providedIn: 'root' })
export class VacancyService {
  private readonly http = inject(HttpClient);
  private readonly url = `${API_BASE_URL}/vacancies`;

  private vacancyUrl(vacancyId: string): string {
    return `${this.url}/${encodeURIComponent(vacancyId)}`;
  }

  // API-063
  list(query: VacancyQuery = {}) {
    let params = new HttpParams()
      .set('page', query.page ?? 1)
      .set('pageSize', query.pageSize ?? 20);

    const search = query.search?.trim();

    if (search) params = params.set('search', search);
    if (query.status) params = params.set('status', query.status);

    if (query.departmentId) {
      params = params.set('departmentId', query.departmentId);
    }

    return this.http.get<PagedResponse<VacancyListItem>>(this.url, { params });
  }

  // API-064
  create(request: CreateVacancyRequest) {
    return this.http.post<VacancyOperation<CreateVacancyResponse>>(this.url, request);
  }

  // API-065
  getDetails(vacancyId: string) {
    return this.http.get<VacancyDetails>(this.vacancyUrl(vacancyId)).pipe(
      tap((vacancy) => validateCriteria(vacancy.criteria)),
    );
  }

  // API-066
  update(vacancyId: string, request: UpdateVacancyRequest) {
    return this.http.patch<VacancyOperation<UpdateVacancyResponse>>(
      this.vacancyUrl(vacancyId),
      request,
    );
  }

  // API-067
  getRevisions(vacancyId: string) {
    return this.http.get<VacancyRevisionHistory>(`${this.vacancyUrl(vacancyId)}/revisions`).pipe(
      tap((history) => history.revisions.forEach((revision) => validateCriteria(revision.criteria))),
    );
  }

  // API-068
  submit(vacancyId: string, request: VacancyRevisionToken) {
    return this.http.post<VacancyOperation<SubmitVacancyResponse>>(
      `${this.vacancyUrl(vacancyId)}/submissions`,
      request,
    );
  }

  // API-069
  decide(vacancyId: string, request: DecideVacancyRequest) {
    return this.http.post<VacancyOperation<DecideVacancyResponse>>(
      `${this.vacancyUrl(vacancyId)}/decisions`,
      request,
    );
  }

  // API-070
  publish(vacancyId: string, request: VacancyRevisionToken) {
    return this.http.post<VacancyOperation<PublishVacancyResponse>>(
      `${this.vacancyUrl(vacancyId)}/publications`,
      request,
    );
  }

  // API-071
  close(vacancyId: string, request: CloseVacancyRequest) {
    return this.http.post<VacancyOperation<CloseVacancyResponse>>(
      `${this.vacancyUrl(vacancyId)}/closures`,
      request,
    );
  }

  // API-023: HR-only, read-only department dependency.
  listDepartments(page = 1, pageSize = 100, search = '') {
    let params = new HttpParams()
      .set('page', page)
      .set('pageSize', pageSize)
      .set('includeArchived', false);

    if (search.trim()) {
      params = params.set('search', search.trim());
    }

    return this.http.get<PagedResponse<DepartmentLookupItem>>(`${API_BASE_URL}/departments`, {
      params,
    });
  }
}
