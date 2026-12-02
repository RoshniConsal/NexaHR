import type {
  LegalHoldScope,
  LegalHoldResponse,
  UpsertLegalHoldRequest,
  ReleaseLegalHoldRequest,
} from '../../models/privacy.models';

import {
  isPrivacyGuid,
  isUtcTimestamp,
} from '../processing-policy/policy-validation';

export const LEGAL_HOLD_SCOPES = [
  'All',
  'Candidate',
  'Employment',
  'Audit',
] as const;

export function isLegalHoldScope(
  value: unknown,
): value is LegalHoldScope {
  return LEGAL_HOLD_SCOPES.some(
    scope => scope === value,
  );
}

export function isLegalHoldReason(
  value: unknown,
): value is string {
  return typeof value === 'string' &&
    value.trim().length >= 3 &&
    value.length <= 1000;
}

export function isLegalHoldRowVersion(
  value: unknown,
): value is string {
  if (
    typeof value !== 'string' ||
    !/^[A-Za-z0-9+/]{11}=$/.test(value)
  ) {
    return false;
  }

  try {
    const decoded = atob(value);

    return decoded.length === 8 &&
      btoa(decoded) === value;
  } catch {
    return false;
  }
}

export function sameIdentifier(
  first: unknown,
  second: unknown,
): boolean {
  return isPrivacyGuid(first) &&
    isPrivacyGuid(second) &&
    first.toLowerCase() === second.toLowerCase();
}

export function createLegalHoldRequest(
  subjectId: unknown,
  scope: unknown,
  reason: unknown,
  confirmed: unknown,
): UpsertLegalHoldRequest | null {
  if (
    !isPrivacyGuid(subjectId) ||
    !isLegalHoldScope(scope) ||
    !isLegalHoldReason(reason) ||
    confirmed !== true
  ) {
    return null;
  }

  return {
    scope,
    reason: reason.trim(),
    rowVersion: null,
  };
}

export function isLegalHoldResponse(
  hold: LegalHoldResponse,
  subjectId: string,
  expectedActive: boolean,
): boolean {
  if (
    !hold ||
    !isPrivacyGuid(hold.legalHoldId) ||
    !sameIdentifier(hold.subjectId, subjectId) ||
    !isLegalHoldScope(hold.scope) ||
    hold.isActive !== expectedActive ||
    !isLegalHoldRowVersion(hold.rowVersion) ||
    !isUtcTimestamp(hold.createdAtUtc)
  ) {
    return false;
  }

  if (
    hold.updatedAtUtc !== null &&
    !isUtcTimestamp(hold.updatedAtUtc)
  ) {
    return false;
  }

  const created = Date.parse(hold.createdAtUtc);

  if (
    hold.updatedAtUtc !== null &&
    Date.parse(hold.updatedAtUtc) < created
  ) {
    return false;
  }

  if (expectedActive) {
    return hold.releasedAtUtc === null;
  }

  return isUtcTimestamp(hold.releasedAtUtc) &&
    Date.parse(hold.releasedAtUtc) >= created;
}

export function updateLegalHoldRequest(
  hold: LegalHoldResponse,
  subjectId: string,
  scope: unknown,
  reason: unknown,
  confirmed: unknown,
): UpsertLegalHoldRequest | null {
  if (
    !isLegalHoldResponse(hold, subjectId, true) ||
    !isLegalHoldScope(scope) ||
    !isLegalHoldReason(reason) ||
    !isLegalHoldRowVersion(hold.rowVersion) ||
    confirmed !== true
  ) {
    return null;
  }

  return {
    scope,
    reason: reason.trim(),
    rowVersion: hold.rowVersion,
  };
}

export function releaseLegalHoldRequest(
  hold: LegalHoldResponse,
  subjectId: string,
  reason: unknown,
  confirmed: unknown,
): ReleaseLegalHoldRequest | null {
  if (
    !isLegalHoldResponse(hold, subjectId, true) ||
    !isLegalHoldReason(reason) ||
    !isLegalHoldRowVersion(hold.rowVersion) ||
    confirmed !== true
  ) {
    return null;
  }

  return {
    reason: reason.trim(),
    rowVersion: hold.rowVersion,
  };
}

export function matchesCreatedHold(
  hold: LegalHoldResponse,
  subjectId: string,
  request: UpsertLegalHoldRequest,
): boolean {
  return request.rowVersion === null &&
    isLegalHoldResponse(hold, subjectId, true) &&
    hold.scope === request.scope;
}

export function matchesUpdatedHold(
  previous: LegalHoldResponse,
  updated: LegalHoldResponse,
  request: UpsertLegalHoldRequest,
): boolean {
  return isLegalHoldResponse(
    previous,
    previous.subjectId,
    true,
  ) &&
    isLegalHoldResponse(
      updated,
      previous.subjectId,
      true,
    ) &&
    sameIdentifier(
      previous.legalHoldId,
      updated.legalHoldId,
    ) &&
    request.rowVersion === previous.rowVersion &&
    updated.scope === request.scope &&
    updated.rowVersion !== previous.rowVersion &&
    updated.createdAtUtc === previous.createdAtUtc;
}

export function matchesReleasedHold(
  previous: LegalHoldResponse,
  released: LegalHoldResponse,
  request: ReleaseLegalHoldRequest,
): boolean {
  return isLegalHoldResponse(
    previous,
    previous.subjectId,
    true,
  ) &&
    isLegalHoldResponse(
      released,
      previous.subjectId,
      false,
    ) &&
    sameIdentifier(
      previous.legalHoldId,
      released.legalHoldId,
    ) &&
    request.rowVersion === previous.rowVersion &&
    released.scope === previous.scope &&
    released.rowVersion !== previous.rowVersion &&
    released.createdAtUtc === previous.createdAtUtc;
}
