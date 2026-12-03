import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

import { API_BASE_URL } from '../../../core/config/api.config';

import type {
  TeamTodayQuery,
  TeamTodayResponse,
} from './team-today.models';

@Injectable({ providedIn: 'root' })
export class TeamTodayApiService {
  private readonly http = inject(HttpClient);

  getTeamToday(query: TeamTodayQuery) {
    let params = new HttpParams()
      .set('page', query.page)
      .set('pageSize', query.pageSize);

    if (query.search?.trim()) {
      params = params.set('search', query.search.trim());
    }

    if (query.status) {
      params = params.set('status', query.status);
    }

    if (query.departmentId) {
      params = params.set('departmentId', query.departmentId);
    }

    return this.http.get<TeamTodayResponse>(
      `${API_BASE_URL}/team/today`,
      { params },
    );
  }
}
