import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  isAuditGuid,
  isValidAuditEvent,
  isValidAuditList,
} from './audit-validation';

import type {
  AuditEventResponse,
} from '../../models/audit.models';

const ACTOR =
  '11111111-1111-4111-8111-111111111111';

const OTHER =
  '22222222-2222-4222-8222-222222222222';

const EVENT =
  '33333333-3333-4333-8333-333333333333';

const ENTITY =
  '44444444-4444-4444-8444-444444444444';

function hrEvent(
  overrides: Partial<AuditEventResponse> = {},
): AuditEventResponse {
  return {
    eventId: EVENT,
    actorUserId: ACTOR,
    actorRole: 'HRManager',
    module: 'Departments',
    action: 'DepartmentCreated',
    entityType: 'Department',
    entityId: ENTITY,
    outcome: 'success',
    reasonCode: null,
    correlationId: null,
    createdAtUtc: '2026-12-02T10:00:00Z',
    isRedacted: true,
    ...overrides,
  };
}

function ceoEvent(
  overrides: Partial<AuditEventResponse> = {},
): AuditEventResponse {
  return hrEvent({
    actorUserId: null,
    entityId: null,
    correlationId: null,
    ...overrides,
  });
}

describe('Audit identifier validation', () => {
  it('accepts a valid UUID', () => {
    expect(isAuditGuid(EVENT)).toBe(true);
  });

  it.each([
    null,
    undefined,
    '',
    'invalid',
    123,
    '../audit-events',
    `${EVENT}/extra`,
  ])('rejects invalid identifiers', value => {
    expect(isAuditGuid(value)).toBe(false);
  });
});

describe('Audit event security', () => {
  it('accepts an authorized HR own record', () => {
    expect(
      isValidAuditEvent(
        hrEvent(), 'HRManager', ACTOR,
      ),
    ).toBe(true);
  });

  it('accepts a redacted CEO record', () => {
    expect(
      isValidAuditEvent(
        ceoEvent(), 'CEO', OTHER,
      ),
    ).toBe(true);
  });

  it('rejects another HR user record', () => {
    expect(
      isValidAuditEvent(
        hrEvent(), 'HRManager', OTHER,
      ),
    ).toBe(false);
  });

  it('rejects missing HR actor identity', () => {
    expect(
      isValidAuditEvent(
        hrEvent({ actorUserId: null }),
        'HRManager',
        ACTOR,
      ),
    ).toBe(false);
  });

  it.each([
    { actorUserId: ACTOR },
    { entityId: ENTITY },
    { correlationId: OTHER },
  ])('rejects CEO identity disclosure', fields => {
    expect(
      isValidAuditEvent(
        ceoEvent(fields), 'CEO', OTHER,
      ),
    ).toBe(false);
  });

  it.each([
    { isRedacted: false },
    { actorRole: 'Employee' },
    { outcome: 'failed' },
    { reasonCode: 'private-reason' },
    { module: 'Recruitment' },
    { action: 'UnknownAction' },
    { entityType: 'UnknownEntity' },
    { createdAtUtc: 'invalid-date' },
    { createdAtUtc: '2026-12-02T10:00:00+05:30' },
    { eventId: 'invalid' },
    { eventId: '00000000-0000-0000-0000-000000000000' },
    { entityId: null },
    { entityId: '00000000-0000-0000-0000-000000000000' },
  ])('rejects unauthorized or invalid HR data', fields => {
    expect(
      isValidAuditEvent(
        hrEvent(fields), 'HRManager', ACTOR,
      ),
    ).toBe(false);
  });

  it.each([
    'DepartmentCreated',
    'DepartmentUpdated',
    'DepartmentArchived',
  ])('accepts authorized department action %s', action => {
    expect(
      isValidAuditEvent(
        hrEvent({ action }), 'HRManager', ACTOR,
      ),
    ).toBe(true);

    expect(
      isValidAuditEvent(
        ceoEvent({ action }), 'CEO', OTHER,
      ),
    ).toBe(true);
  });

  it('accepts authorized company settings activity', () => {
    const fields = {
      module: 'Company',
      action: 'CompanySettingsUpdated',
      entityType: 'CompanySettings',
      entityId: null,
    };

    expect(
      isValidAuditEvent(
        hrEvent(fields), 'HRManager', ACTOR,
      ),
    ).toBe(true);

    expect(
      isValidAuditEvent(
        ceoEvent(fields), 'CEO', OTHER,
      ),
    ).toBe(true);
  });

  it.each([
    'EmployeeUpdated',
    'WorkEmailVerificationRequested',
  ])('restricts employee activity to HR', action => {
    const fields = {
      module: 'Employees',
      entityType: 'Employee',
      action,
    };

    expect(
      isValidAuditEvent(
        hrEvent(fields), 'HRManager', ACTOR,
      ),
    ).toBe(true);

    expect(
      isValidAuditEvent(
        ceoEvent(fields), 'CEO', OTHER,
      ),
    ).toBe(false);
  });

  it.each([null, undefined, {}, [], 'invalid'])(
    'rejects malformed event responses',
    value => {
      expect(
        isValidAuditEvent(
          value, 'HRManager', ACTOR,
        ),
      ).toBe(false);
    },
  );
});

describe('Audit list response validation', () => {
  function response(
    overrides: Record<string, unknown> = {},
  ) {
    return {
      items: [hrEvent()],
      page: 1,
      pageSize: 20,
      totalCount: 1,
      ...overrides,
    };
  }

  it('accepts a valid list', () => {
    expect(
      isValidAuditList(
        response(), 'HRManager', 1, 20, ACTOR,
      ),
    ).toBe(true);
  });

  it('accepts an empty list', () => {
    expect(
      isValidAuditList(
        response({ items: [], totalCount: 0 }),
        'HRManager', 1, 20, ACTOR,
      ),
    ).toBe(true);
  });

  it.each([
    { page: 2 },
    { pageSize: 50 },
    { totalCount: -1 },
    { totalCount: 1.5 },
    { totalCount: '1' },
    { items: null },
    { items: [null] },
    { items: [hrEvent(), hrEvent()], totalCount: 2 },
    { items: [hrEvent({ actorUserId: OTHER })] },
  ])('rejects invalid list responses', fields => {
    expect(
      isValidAuditList(
        response(fields),
        'HRManager', 1, 20, ACTOR,
      ),
    ).toBe(false);
  });

  it('rejects identity leakage in a CEO list', () => {
    expect(
      isValidAuditList(
        response(), 'CEO', 1, 20, OTHER,
      ),
    ).toBe(false);
  });

  it('accepts a properly redacted CEO list', () => {
    expect(
      isValidAuditList(
        response({ items: [ceoEvent()] }),
        'CEO', 1, 20, OTHER,
      ),
    ).toBe(true);
  });
});


describe('Strict audit response hardening', () => {
  it.each([
    '2026-12-02T10:00:00Z',
    '2026-12-02T10:00:00.123Z',
    '2026-12-02T10:00:00.1234567Z',
    '2028-02-29T10:00:00Z',
  ])('accepts valid UTC timestamps: %s', createdAtUtc => {
    expect(
      isValidAuditEvent(
        hrEvent({ createdAtUtc }),
        'HRManager',
        ACTOR,
      ),
    ).toBe(true);
  });

  it.each([
    '2026-02-30T10:00:00Z',
    '2026-02-29T10:00:00Z',
    '2026-13-01T10:00:00Z',
    '2026-12-02T24:00:00Z',
    '2026-12-02T10:60:00Z',
    '2026-12-02T10:00:60Z',
    '2026-12-02T10:00Z',
    '2026-12-02',
    '0000-01-01T10:00:00Z',
    '2026-12-02T10:00:00.12345678Z',
    '2026-12-02T10:00:00+00:00',
  ])('rejects invalid UTC timestamps: %s', createdAtUtc => {
    expect(
      isValidAuditEvent(
        hrEvent({ createdAtUtc }),
        'HRManager',
        ACTOR,
      ),
    ).toBe(false);
  });

  it.each([
    '',
    'invalid',
    'private-text',
    'https://example.test',
  ])('rejects invalid correlation identifiers', correlationId => {
    expect(
      isValidAuditEvent(
        hrEvent({ correlationId }),
        'HRManager',
        ACTOR,
      ),
    ).toBe(false);
  });

  it('accepts a valid HR correlation UUID', () => {
    expect(
      isValidAuditEvent(
        hrEvent({ correlationId: OTHER }),
        'HRManager',
        ACTOR,
      ),
    ).toBe(true);
  });

  it.each([
    '',
    'invalid',
    '00000000-0000-0000-0000-000000000000',
  ])('rejects invalid current actor identifiers', actorUserId => {
    expect(
      isValidAuditEvent(
        hrEvent({ actorUserId }),
        'HRManager',
        actorUserId,
      ),
    ).toBe(false);

    expect(
      isValidAuditEvent(
        ceoEvent(),
        'CEO',
        actorUserId,
      ),
    ).toBe(false);
  });
});
