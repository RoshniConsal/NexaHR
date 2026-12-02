import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

import type { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';

import type {
  DashboardResponse,
  PendingActionsResponse,
} from '../models/dashboard.models';

@Injectable({
  providedIn: 'root',
})
export class DashboardApiService {
  private readonly http = inject(HttpClient);

  private readonly baseUrl =
    `${API_BASE_URL}/dashboard`;

  /**
   * API-148: Retrieve the authenticated user's
   * role-specific dashboard.
   *
   * The backend determines the actor and role.
   * No client-supplied user ID or role is required.
   */
  getDashboard(): Observable<DashboardResponse> {
    return this.http.get<DashboardResponse>(
      this.baseUrl,
    );
  }

  /**
   * API-149: Retrieve authorized pending actions.
   *
   * The existing authentication interceptor
   * supplies the access token.
   *
   * No role, user ID, or query parameters
   * are supplied by the frontend.
   */
  getPendingActions():
    Observable<PendingActionsResponse> {
    return this.http.get<PendingActionsResponse>(
      `${this.baseUrl}/pending-actions`,
    );
  }
}
