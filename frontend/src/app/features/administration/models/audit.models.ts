export type AuditAccessRole = 'CEO' | 'HRManager';

export interface AuditEventFilters {
  readonly module?: string;
  readonly action?: string;
  readonly outcome?: string;
  readonly actorUserId?: string;
  readonly entityId?: string;
  readonly fromUtc?: string;
  readonly toUtc?: string;
}

export interface AuditEventQuery extends AuditEventFilters {
  readonly page?: number;
  readonly pageSize?: number;
}

export interface AuditEventResponse {
  readonly eventId: string;
  readonly actorUserId: string | null;
  readonly actorRole: string;
  readonly module: string;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly outcome: string;
  readonly reasonCode: string | null;
  readonly correlationId: string | null;
  readonly createdAtUtc: string;
  readonly isRedacted: boolean;
}

export interface AuditEventListResponse {
  readonly items: readonly AuditEventResponse[];
  readonly page: number;
  readonly pageSize: number;
  readonly totalCount: number;
}
