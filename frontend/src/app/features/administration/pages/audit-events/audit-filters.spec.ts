import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  emptyAuditFilters,
  validateAuditFilters,
} from './audit-filters';

const ACTOR =
  '11111111-1111-4111-8111-111111111111';

describe('Audit filter validation', () => {
  it('creates independent empty filter drafts', () => {
    const first = emptyAuditFilters();
    const second = emptyAuditFilters();

    first.module = 'Departments';

    expect(second.module).toBe('');
  });

  it.each(['CEO', 'HRManager'] as const)(
    'accepts empty filters for %s',
    role => {
      expect(
        validateAuditFilters(
          emptyAuditFilters(), role,
        ),
      ).toEqual({
        valid: true,
        filters: {},
      });
    },
  );

  it('trims filter values', () => {
    expect(
      validateAuditFilters({
        ...emptyAuditFilters(),
        module: ' Departments ',
        action: ' DepartmentCreated ',
        outcome: ' success ',
      }, 'HRManager'),
    ).toEqual({
      valid: true,
      filters: {
        module: 'Departments',
        action: 'DepartmentCreated',
        outcome: 'success',
      },
    });
  });

  it('accepts authorized HR identity filters', () => {
    expect(
      validateAuditFilters({
        ...emptyAuditFilters(),
        actorUserId: ACTOR,
        entityId: ACTOR,
      }, 'HRManager'),
    ).toEqual({
      valid: true,
      filters: {
        actorUserId: ACTOR,
        entityId: ACTOR,
      },
    });
  });

  it.each([
    { actorUserId: ACTOR },
    { entityId: ACTOR },
  ])('rejects CEO identity filters', fields => {
    expect(
      validateAuditFilters({
        ...emptyAuditFilters(),
        ...fields,
      }, 'CEO').valid,
    ).toBe(false);
  });

  it.each([
    { module: 'x'.repeat(51) },
    { action: 'x'.repeat(101) },
    { outcome: 'x'.repeat(31) },
    { outcome: 'failed' },
    { actorUserId: 'invalid' },
    { entityId: 'invalid' },
    { fromUtc: 'invalid' },
    { toUtc: 'invalid' },
    { fromUtc: '2026-02-30T10:00' },
    { fromUtc: '2026-13-01T10:00' },
    { fromUtc: '2026-12-02T25:00' },
    { fromUtc: '0000-01-01T10:00' },
    { fromUtc: '2026-12-02T10:00Z' },
    {
      fromUtc: '2026-12-03T10:00',
      toUtc: '2026-12-02T10:00',
    },
  ])('rejects invalid filter input', fields => {
    expect(
      validateAuditFilters({
        ...emptyAuditFilters(),
        ...fields,
      }, 'HRManager').valid,
    ).toBe(false);
  });

  it('converts datetime-local values to UTC', () => {
    expect(
      validateAuditFilters({
        ...emptyAuditFilters(),
        fromUtc: '2026-12-02T09:00',
        toUtc: '2026-12-02T10:00',
      }, 'CEO'),
    ).toEqual({
      valid: true,
      filters: {
        fromUtc: '2026-12-02T09:00:00.000Z',
        toUtc: '2026-12-02T10:00:00.000Z',
      },
    });
  });

  it('accepts an inclusive equal UTC boundary', () => {
    expect(
      validateAuditFilters({
        ...emptyAuditFilters(),
        fromUtc: '2026-12-02T10:00',
        toUtc: '2026-12-02T10:00',
      }, 'HRManager').valid,
    ).toBe(true);
  });

  it('accepts a valid leap-year date', () => {
    expect(
      validateAuditFilters({
        ...emptyAuditFilters(),
        fromUtc: '2028-02-29T10:00',
      }, 'HRManager').valid,
    ).toBe(true);
  });

  it('omits whitespace-only filters', () => {
    expect(
      validateAuditFilters({
        ...emptyAuditFilters(),
        module: '   ',
        action: '   ',
        outcome: '   ',
      }, 'CEO'),
    ).toEqual({
      valid: true,
      filters: {},
    });
  });
});
