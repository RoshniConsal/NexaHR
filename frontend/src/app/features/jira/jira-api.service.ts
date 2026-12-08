import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

import { API_BASE_URL } from '../../core/config/api.config';

import type {
  JiraConnection,
  UpdateJiraConnectionRequest,
  JiraAccountQuery,
  JiraAccountSearchResponse,
  JiraMappingQuery,
  JiraMappingListResponse,
  JiraEmployeeMapping,
  UpdateJiraMappingRequest,
  JiraMappingRemovalResponse,
  CreateJiraSyncRunRequest,
  JiraSyncRun,
  JiraTaskQuery,
  JiraTasksResponse,
} from './jira.models';

@Injectable({ providedIn: 'root' })
export class JiraApiService {
  private readonly http = inject(HttpClient);

  private readonly base =
    `${API_BASE_URL}/integrations/jira`;

  private params(
    values: Record<string, string | number | undefined | null>,
  ): HttpParams {
    let params = new HttpParams();

    for (const [key, value] of Object.entries(values)) {
      if (value !== undefined && value !== null) {
        params = params.set(key, String(value));
      }
    }

    return params;
  }

  // API-136
  getConnection() {
    return this.http.get<JiraConnection>(
      `${this.base}/connection`,
    );
  }

  // API-137
  updateConnection(request: UpdateJiraConnectionRequest) {
    return this.http.put<JiraConnection>(
      `${this.base}/connection`,
      request,
    );
  }

  // API-138
  searchAccounts(query: JiraAccountQuery) {
    return this.http.get<JiraAccountSearchResponse>(
      `${this.base}/accounts`,
      {
        params: this.params({
          query: query.query,
          accountId: query.accountId,
          startAt: query.startAt ?? 0,
        }),
      },
    );
  }

  // API-139
  getMappings(query: JiraMappingQuery = {}) {
    return this.http.get<JiraMappingListResponse>(
      `${this.base}/mappings`,
      {
        params: this.params({
          employeeId: query.employeeId,
          page: query.page ?? 1,
          pageSize: query.pageSize ?? 50,
        }),
      },
    );
  }

  // API-140
  updateMapping(
    employeeId: string,
    request: UpdateJiraMappingRequest,
  ) {
    return this.http.put<JiraEmployeeMapping>(
      `${this.base}/mappings/${encodeURIComponent(employeeId)}`,
      request,
    );
  }

  // API-141
  removeMapping(
    employeeId: string,
    expectedConfigurationVersion: number,
    expectedMappingVersion: number,
  ) {
    return this.http.delete<JiraMappingRemovalResponse>(
      `${this.base}/mappings/${encodeURIComponent(employeeId)}`,
      {
        params: this.params({
          expectedConfigurationVersion,
          expectedMappingVersion,
        }),
      },
    );
  }

  // API-142
  createSyncRun(request: CreateJiraSyncRunRequest) {
    return this.http.post<JiraSyncRun>(
      `${this.base}/sync-runs`,
      request,
    );
  }

  // API-143
  getTasks(query: JiraTaskQuery = {}) {
    return this.http.get<JiraTasksResponse>(
      `${this.base}/tasks`,
      {
        params: this.params({
          page: query.page ?? 1,
          pageSize: query.pageSize ?? 50,
          runId: query.runId,
        }),
      },
    );
  }
}
