/**
 * API-148 and API-149 response contracts.
 *
 * Source:
 * NexaHR.Application/DTOs/Dashboard/
 * DashboardResponses.cs
 *
 * Nullable values must remain nullable.
 * Unavailable values must never become fake zeroes.
 */

export type DashboardDataStatus =
  | 'available'
  | 'stale'
  | 'unavailable';

export interface DashboardMetric {
  readonly key: string;
  readonly label: string;
  readonly value: number | null;
  readonly status: string;
}

export interface DashboardResponse {
  readonly role: string;
  readonly generatedAtUtc: string;
  readonly isPartial: boolean;
  readonly metrics: readonly DashboardMetric[];
  readonly pendingIntegrations: readonly string[];
}

export interface PendingActionItem {
  readonly key: string;
  readonly label: string;
  readonly count: number | null;
  readonly deepLink: string | null;
  readonly status: string;
}

export interface PendingActionsResponse {
  readonly role: string;
  readonly generatedAtUtc: string;
  readonly isPartial: boolean;
  readonly totalPendingActions: number | null;
  readonly actions: readonly PendingActionItem[];
  readonly pendingIntegrations: readonly string[];
}
