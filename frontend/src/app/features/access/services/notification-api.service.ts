import {
  HttpClient,
  HttpParams,
} from '@angular/common/http';

import {
  inject,
  Injectable,
} from '@angular/core';

import type { Observable } from 'rxjs';

import { API_BASE_URL } from '../../../core/config/api.config';

import type {
  NotificationListResponse,
  NotificationOperationResponse,
  NotificationQuery,
} from '../models/notification.models';

@Injectable({
  providedIn: 'root',
})
export class NotificationApiService {
  private readonly http = inject(HttpClient);

  private readonly baseUrl =
    `${API_BASE_URL}/notifications`;

  /**
   * API-144: List own notifications and unread count.
   *
   * The existing authentication interceptor supplies
   * the authenticated user's access token.
   */
  getNotifications(
    query: NotificationQuery = {},
  ): Observable<NotificationListResponse> {
    let params = new HttpParams();

    if (query.unreadOnly !== undefined) {
      params = params.set(
        'unreadOnly',
        query.unreadOnly,
      );
    }

    const type = query.type?.trim();

    if (type) {
      params = params.set('type', type);
    }

    if (query.page !== undefined) {
      params = params.set('page', query.page);
    }

    if (query.pageSize !== undefined) {
      params = params.set(
        'pageSize',
        query.pageSize,
      );
    }

    return this.http.get<NotificationListResponse>(
      this.baseUrl,
      { params },
    );
  }

  /**
   * API-145: Retrieve own notification details.
   *
   * Viewing details does not automatically mark
   * the notification as read.
   */
  getNotification(
    notificationId: string,
  ): Observable<NotificationOperationResponse> {
    const id = encodeURIComponent(notificationId);

    return this.http.get<NotificationOperationResponse>(
      `${this.baseUrl}/${id}`,
    );
  }

  /**
   * API-146: Mark one own notification as read.
   *
   * This backend endpoint requires no request body.
   */
  markAsRead(
    notificationId: string,
  ): Observable<NotificationOperationResponse> {
    const id = encodeURIComponent(notificationId);

    return this.http.put<NotificationOperationResponse>(
      `${this.baseUrl}/${id}/read`,
      null,
    );
  }

  /**
   * API-147: Mark all permitted own notifications read.
   *
   * This operation is not limited to the current
   * page or applied notification filters.
   */
  markAllAsRead():
    Observable<NotificationOperationResponse> {
    return this.http.post<NotificationOperationResponse>(
      `${this.baseUrl}/mark-all-read`,
      null,
    );
  }
}
