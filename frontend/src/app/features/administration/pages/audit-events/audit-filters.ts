import type {
  AuditAccessRole,
  AuditEventFilters,
} from '../../models/audit.models';

import { isAuditGuid } from './audit-validation';

export interface AuditFilterDraft {
  module: string;
  action: string;
  outcome: string;
  actorUserId: string;
  entityId: string;
  fromUtc: string;
  toUtc: string;
}

export type AuditFilterResult =
  | {
      readonly valid: true;
      readonly filters: AuditEventFilters;
    }
  | {
      readonly valid: false;
      readonly message: string;
    };

export function emptyAuditFilters(): AuditFilterDraft {
  return {
    module: '',
    action: '',
    outcome: '',
    actorUserId: '',
    entityId: '',
    fromUtc: '',
    toUtc: '',
  };
}

function normalizeUtc(value: string): string | null {
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ||
    value.startsWith('0000-')
  ) {
    return null;
  }

  const date = new Date(`${value}:00.000Z`);

  if (!Number.isFinite(date.getTime())) {
    return null;
  }

  const normalized = date.toISOString();

  return normalized.slice(0, 16) === value
    ? normalized
    : null;
}

export function validateAuditFilters(
  draft: AuditFilterDraft,
  role: AuditAccessRole,
): AuditFilterResult {
  if (role !== 'CEO' && role !== 'HRManager') {
    return {
      valid: false,
      message: 'Audit access is unavailable.',
    };
  }

  const module = draft.module.trim();
  const action = draft.action.trim();
  const outcome = draft.outcome.trim();

  const actorUserId = draft.actorUserId.trim();
  const entityId = draft.entityId.trim();

  if (module.length > 50) {
    return {
      valid: false,
      message: 'Module must not exceed 50 characters.',
    };
  }

  if (action.length > 100) {
    return {
      valid: false,
      message: 'Action must not exceed 100 characters.',
    };
  }

  if (outcome.length > 30) {
    return {
      valid: false,
      message: 'Outcome must not exceed 30 characters.',
    };
  }

  if (outcome && outcome !== 'success') {
    return {
      valid: false,
      message: 'Only successful audit events are supported.',
    };
  }

  if (role === 'CEO' && (actorUserId || entityId)) {
    return {
      valid: false,
      message: 'Identity-based filters are not permitted.',
    };
  }

  if (actorUserId && !isAuditGuid(actorUserId)) {
    return {
      valid: false,
      message: 'Enter a valid Actor User ID.',
    };
  }

  if (entityId && !isAuditGuid(entityId)) {
    return {
      valid: false,
      message: 'Enter a valid Entity ID.',
    };
  }

  const fromUtc = draft.fromUtc
    ? normalizeUtc(draft.fromUtc)
    : undefined;

  const toUtc = draft.toUtc
    ? normalizeUtc(draft.toUtc)
    : undefined;

  if (fromUtc === null || toUtc === null) {
    return {
      valid: false,
      message: 'Enter valid UTC dates and times.',
    };
  }

  if (
    fromUtc &&
    toUtc &&
    Date.parse(fromUtc) > Date.parse(toUtc)
  ) {
    return {
      valid: false,
      message: 'From UTC must not be later than To UTC.',
    };
  }

  return {
    valid: true,
    filters: {
      ...(module ? { module } : {}),
      ...(action ? { action } : {}),
      ...(outcome ? { outcome } : {}),
      ...(actorUserId ? { actorUserId } : {}),
      ...(entityId ? { entityId } : {}),
      ...(fromUtc ? { fromUtc } : {}),
      ...(toUtc ? { toUtc } : {}),
    },
  };
}
