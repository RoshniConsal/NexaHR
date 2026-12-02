/**
 * API-144: Own notification list query.
 *
 * Unread count returned by the API is independent
 * of the applied list filters.
 */
export interface NotificationQuery {
  unreadOnly?: boolean;
  type?: string;
  page?: number;
  pageSize?: number;
}

/**
 * Own notification returned by the backend.
 *
 * Notification types are backend-defined.
 * Deep links are currently returned as null.
 */
export interface NotificationResponse {
  notificationId: string;
  type: string;
  title: string;
  message: string;
  deepLink: string | null;
  isRead: boolean;
  readAtUtc: string | null;
  createdAtUtc: string;
}

/**
 * API-144 response.
 */
export interface NotificationListResponse {
  items: NotificationResponse[];
  page: number;
  pageSize: number;
  totalCount: number;
  unreadCount: number;
}

/**
 * API-145, API-146 and API-147 response.
 *
 * updatedCount may be zero for an already-read
 * notification or when no unread notifications exist.
 *
 * notification is null for the mark-all-read operation.
 */
export interface NotificationOperationResponse {
  success: boolean;
  code: string;
  message: string;
  updatedCount: number;
  notification: NotificationResponse | null;
}
