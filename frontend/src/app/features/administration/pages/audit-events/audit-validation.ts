import type {
  AuditAccessRole,
  AuditEventResponse,
  AuditEventListResponse,
} from '../../models/audit.models';

export function isAuditGuid(
  value: unknown,
): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(value);
}

function isNullableGuid(value: unknown): boolean {
  return value === null || isAuditGuid(value);
}


const EMPTY_AUDIT_GUID =
  '00000000-0000-0000-0000-000000000000';

function isStrictAuditUtc(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }

  const match =
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,7}))?Z$/
      .exec(value);

  if (!match || value.startsWith('0000-')) {
    return false;
  }

  const date = new Date(value);

  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 19) === match[1];
}

export function isValidAuditEvent(
  value: unknown,
  role: AuditAccessRole,
  actorUserId: string,
): value is AuditEventResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const event = value as AuditEventResponse;

  if (
    !isAuditGuid(actorUserId) ||
    actorUserId === EMPTY_AUDIT_GUID ||
    !isStrictAuditUtc(event.createdAtUtc) ||
    (
      event.correlationId !== null &&
      !isAuditGuid(event.correlationId)
    )
  ) {
    return false;
  }


  if (
    !isAuditGuid(event.eventId) ||
    !isNullableGuid(event.actorUserId) ||
    typeof event.actorRole !== 'string' ||
    typeof event.module !== 'string' ||
    typeof event.action !== 'string' ||
    typeof event.entityType !== 'string' ||
    !isNullableGuid(event.entityId) ||
    typeof event.outcome !== 'string' ||
    event.reasonCode !== null ||
    !(
      event.correlationId === null ||
      typeof event.correlationId === 'string'
    ) ||
    typeof event.createdAtUtc !== 'string' ||
    !Number.isFinite(Date.parse(event.createdAtUtc)) ||
    event.isRedacted !== true
  ) {
    return false;
  }

  if (
    event.actorRole !== 'HRManager' ||
    event.outcome !== 'success' ||
    !event.createdAtUtc.endsWith('Z') ||
    event.eventId ===
      '00000000-0000-0000-0000-000000000000'
  ) {
    return false;
  }

  const department =
    event.module === 'Departments' &&
    event.entityType === 'Department' &&
    [
      'DepartmentCreated',
      'DepartmentUpdated',
      'DepartmentArchived',
    ].includes(event.action);

  const company =
    event.module === 'Company' &&
    event.entityType === 'CompanySettings' &&
    event.action === 'CompanySettingsUpdated';

  const employee =
    event.module === 'Employees' &&
    event.entityType === 'Employee' &&
    [
      'EmployeeUpdated',
      'WorkEmailVerificationRequested',
    ].includes(event.action);

  if (role === 'CEO') {
    return (department || company) &&
      event.actorUserId === null &&
      event.entityId === null &&
      event.correlationId === null;
  }

  if (
    role !== 'HRManager' ||
    !isAuditGuid(actorUserId) ||
    !isAuditGuid(event.actorUserId) ||
    event.actorUserId.toLowerCase() !==
      actorUserId.toLowerCase() ||
    !(department || company || employee)
  ) {
    return false;
  }

  if (company) {
    return event.entityId === null;
  }

  return isAuditGuid(event.entityId) &&
    event.entityId !==
      '00000000-0000-0000-0000-000000000000';
}

export function isValidAuditList(
  value: unknown,
  role: AuditAccessRole,
  page: number,
  pageSize: number,
  actorUserId: string,
): value is AuditEventListResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const response = value as AuditEventListResponse;

  if (
    !Array.isArray(response.items) ||
    response.page !== page ||
    response.pageSize !== pageSize ||
    !Number.isSafeInteger(response.totalCount) ||
    response.totalCount < 0 ||
    response.items.length > pageSize ||
    response.items.length > response.totalCount
  ) {
    return false;
  }

  const ids = new Set<string>();

  for (const event of response.items) {
    if (!isValidAuditEvent(event, role, actorUserId)) {
      return false;
    }

    const id = event.eventId.toLowerCase();

    if (ids.has(id)) {
      return false;
    }

    ids.add(id);
  }

  return true;
}
