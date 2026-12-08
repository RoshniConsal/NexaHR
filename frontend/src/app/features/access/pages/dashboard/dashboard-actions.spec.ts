import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  ROLE_ACTIONS,
  isValidActionCount,
  isValidPendingAction,
  isValidPendingActionsResponse,
} from './dashboard-actions';

import type {
  AppRole,
} from '../../../../core/auth/auth.models';

import type {
  PendingActionItem,
  PendingActionsResponse,
} from '../../models/dashboard.models';

describe('Dashboard pending action validation', () => {
  const action: PendingActionItem = {
    key: 'vacancy_approvals',
    label: 'Vacancies awaiting approval',
    count: 3,
    status: 'available',
    deepLink: null,
  };

  function response(
    overrides: Partial<PendingActionsResponse> = {},
  ): PendingActionsResponse {
    return {
      role: 'CEO',
      generatedAtUtc: '2026-12-02T10:00:00Z',
      isPartial: false,
      totalPendingActions: 3,
      actions: [action],
      pendingIntegrations: [],
      ...overrides,
    };
  }

  it.each([
    ['CEO', 3],
    ['HRManager', 7],
    ['Employee', 2],
    ['Candidate', 1],
  ] as const)(
    'defines the correct action count for %s',
    (role, count) => {
      expect(ROLE_ACTIONS[role]).toHaveLength(count);

      const keys = ROLE_ACTIONS[role].map(
        item => item.key,
      );

      expect(new Set(keys).size).toBe(count);
    },
  );

  it.each([
    'CEO',
    'HRManager',
    'Employee',
    'Candidate',
  ] as const)(
    'accepts valid action data for %s',
    role => {
      const actions = ROLE_ACTIONS[role].map(
        item => ({
          key: item.key,
          label: item.label,
          count: 1,
          status: 'available',
          deepLink: null,
        }),
      );

      expect(
        isValidPendingActionsResponse(
          response({
            role,
            actions,
            totalPendingActions: actions.length,
          }),
          role,
        ),
      ).toBe(true);
    },
  );

  it.each([
    0,
    1,
    100,
    Number.MAX_SAFE_INTEGER,
  ])('accepts valid count %s', count => {
    expect(isValidActionCount(count)).toBe(true);
  });

  it.each([
    -1,
    1.5,
    NaN,
    Infinity,
    -Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    '3',
    null,
    undefined,
    true,
  ])('rejects invalid count %s', count => {
    expect(isValidActionCount(count)).toBe(false);
  });

  it('accepts an available action', () => {
    expect(isValidPendingAction(action)).toBe(true);
  });

  it('preserves a genuine zero count', () => {
    expect(
      isValidPendingAction({
        ...action,
        count: 0,
      }),
    ).toBe(true);
  });

  it('accepts stale cached counts', () => {
    expect(
      isValidPendingAction({
        ...action,
        status: 'stale',
      }),
    ).toBe(true);
  });

  it('accepts an unavailable null count', () => {
    expect(
      isValidPendingAction({
        ...action,
        status: 'unavailable',
        count: null,
      }),
    ).toBe(true);
  });

  it('rejects unavailable data with a numeric count', () => {
    expect(
      isValidPendingAction({
        ...action,
        status: 'unavailable',
        count: 0,
      }),
    ).toBe(false);
  });

  it('rejects available data with a null count', () => {
    expect(
      isValidPendingAction({
        ...action,
        count: null,
      }),
    ).toBe(false);
  });

  it('rejects stale data with a null count', () => {
    expect(
      isValidPendingAction({
        ...action,
        status: 'stale',
        count: null,
      }),
    ).toBe(false);
  });

  it('rejects an unknown status', () => {
    expect(
      isValidPendingAction({
        ...action,
        status: 'unknown',
      }),
    ).toBe(false);
  });

  it('rejects a null action', () => {
    expect(
      isValidPendingAction(
        null as unknown as PendingActionItem,
      ),
    ).toBe(false);
  });

  it('rejects an invalid action key type', () => {
    expect(
      isValidPendingAction({
        ...action,
        key: 123 as unknown as string,
      }),
    ).toBe(false);
  });

  it('rejects an invalid action label type', () => {
    expect(
      isValidPendingAction({
        ...action,
        label: null as unknown as string,
      }),
    ).toBe(false);
  });

  it('rejects an invalid deep link type', () => {
    expect(
      isValidPendingAction({
        ...action,
        deepLink: 123 as unknown as string,
      }),
    ).toBe(false);
  });

  it('accepts a valid CEO response', () => {
    expect(
      isValidPendingActionsResponse(
        response(),
        'CEO',
      ),
    ).toBe(true);
  });

  it.each([
    'HRManager',
    'Employee',
    'Candidate',
  ] as const)(
    'rejects CEO data for %s',
    role => {
      expect(
        isValidPendingActionsResponse(
          response(),
          role,
        ),
      ).toBe(false);
    },
  );

  it('rejects another role action key', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          actions: [{
            ...action,
            key: 'offer_responses',
          }],
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects duplicate action keys', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          actions: [action, action],
          totalPendingActions: 6,
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects an unknown action key', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          actions: [{
            ...action,
            key: 'unknown_action',
          }],
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects an incorrect total', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          totalPendingActions: 99,
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects a negative total', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          totalPendingActions: -1,
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects a null total for complete data', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          totalPendingActions: null,
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('accepts an empty response with zero total', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          actions: [],
          totalPendingActions: 0,
        }),
        'CEO',
      ),
    ).toBe(true);
  });

  it('rejects an empty response with nonzero total', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          actions: [],
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('accepts partial data with known total', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          isPartial: true,
          actions: [
            action,
            {
              ...action,
              key: 'leave_approvals',
              status: 'unavailable',
              count: null,
            },
          ],
        }),
        'CEO',
      ),
    ).toBe(true);
  });

  it('accepts partial data with an unavailable total', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          isPartial: true,
          totalPendingActions: null,
        }),
        'CEO',
      ),
    ).toBe(true);
  });

  it('rejects an incorrect partial total', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          isPartial: true,
          totalPendingActions: 50,
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects unavailable actions in complete data', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          actions: [{
            ...action,
            status: 'unavailable',
            count: null,
          }],
          totalPendingActions: 0,
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects invalid timestamps', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          generatedAtUtc: 'invalid-date',
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects malformed action collections', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          actions: null as unknown as PendingActionItem[],
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects malformed integration metadata', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          pendingIntegrations: [
            123 as unknown as string,
          ],
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects invalid partial flags', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          isPartial: 'true' as unknown as boolean,
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects an overflowing action total', () => {
    expect(
      isValidPendingActionsResponse(
        response({
          actions: [
            {
              ...action,
              count: Number.MAX_SAFE_INTEGER,
            },
            {
              ...action,
              key: 'leave_approvals',
              count: 1,
            },
          ],
          totalPendingActions:
            Number.MAX_SAFE_INTEGER,
        }),
        'CEO',
      ),
    ).toBe(false);
  });

  it('rejects a null response', () => {
    expect(
      isValidPendingActionsResponse(
        null as unknown as PendingActionsResponse,
        'CEO',
      ),
    ).toBe(false);
  });
});
