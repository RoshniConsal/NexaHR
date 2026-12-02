import type {
  AppRole,
} from '../../../../core/auth/auth.models';

import type {
  PendingActionItem,
  PendingActionsResponse,
} from '../../models/dashboard.models';

export interface PendingActionDefinition {
  readonly key: string;
  readonly label: string;
  readonly description: string;
}

export const ROLE_ACTIONS:
  Readonly<Record<AppRole, readonly PendingActionDefinition[]>> = {
  CEO: [
    {
      key: 'vacancy_approvals',
      label: 'Vacancies awaiting approval',
      description: 'Vacancies requiring executive approval',
    },
    {
      key: 'leave_approvals',
      label: 'HR leave and cancellation approvals',
      description: 'HR requests requiring independent approval',
    },
    {
      key: 'attendance_corrections',
      label: 'HR attendance corrections',
      description: 'HR corrections requiring independent review',
    },
  ],

  HRManager: [
    {
      key: 'application_reviews',
      label: 'Applications awaiting review',
      description: 'Candidate applications requiring review',
    },
    {
      key: 'employee_activations',
      label: 'Accepted offers awaiting activation',
      description: 'Accepted offers requiring employee activation',
    },
    {
      key: 'onboarding_tasks',
      label: 'Pending HR onboarding tasks',
      description: 'Onboarding tasks requiring HR action',
    },
    {
      key: 'missing_clock_outs',
      label: 'My missing clock-outs',
      description: 'Your previous incomplete attendance sessions',
    },
    {
      key: 'interview_actions',
      label: 'Pending interview actions',
      description: 'Interviews requiring HR action',
    },
    {
      key: 'leave_approvals',
      label: 'Leave and cancellation approvals',
      description: 'Requests awaiting your approval',
    },
    {
      key: 'attendance_corrections',
      label: 'Attendance corrections',
      description: 'Corrections awaiting your review',
    },
  ],

  Employee: [
    {
      key: 'onboarding_tasks',
      label: 'My pending onboarding tasks',
      description: 'Your assigned onboarding tasks',
    },
    {
      key: 'missing_clock_outs',
      label: 'My missing clock-outs',
      description: 'Your previous incomplete attendance sessions',
    },
  ],

  Candidate: [
    {
      key: 'offer_responses',
      label: 'Offers awaiting my response',
      description: 'Offers requiring your decision',
    },
  ],
};

export function isValidActionCount(
  value: unknown,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

export function isValidPendingAction(
  action: PendingActionItem,
): boolean {
  if (
    !action ||
    typeof action.key !== 'string' ||
    typeof action.label !== 'string' ||
    (
      action.deepLink !== null &&
      typeof action.deepLink !== 'string'
    )
  ) {
    return false;
  }

  if (action.status === 'unavailable') {
    return action.count === null;
  }

  if (
    action.status !== 'available' &&
    action.status !== 'stale'
  ) {
    return false;
  }

  return isValidActionCount(action.count);
}

export function isValidPendingActionsResponse(
  response: PendingActionsResponse,
  role: AppRole,
): boolean {
  if (
    !response ||
    response.role !== role ||
    typeof response.generatedAtUtc !== 'string' ||
    !Number.isFinite(Date.parse(response.generatedAtUtc)) ||
    typeof response.isPartial !== 'boolean' ||
    !Array.isArray(response.actions) ||
    !Array.isArray(response.pendingIntegrations) ||
    !response.pendingIntegrations.every(
      item => typeof item === 'string',
    )
  ) {
    return false;
  }

  if (
    response.totalPendingActions !== null &&
    !isValidActionCount(response.totalPendingActions)
  ) {
    return false;
  }

  const allowed = new Set(
    ROLE_ACTIONS[role].map(item => item.key),
  );

  const seen = new Set<string>();

  let knownTotal = 0;
  let hasUnavailable = false;

  for (const action of response.actions) {
    if (
      !isValidPendingAction(action) ||
      !allowed.has(action.key) ||
      seen.has(action.key)
    ) {
      return false;
    }

    seen.add(action.key);

    if (action.count === null) {
      hasUnavailable = true;
    } else {
      knownTotal += action.count;
    }
  }

  if (!Number.isSafeInteger(knownTotal)) {
    return false;
  }

  if (!response.isPartial) {
    if (
      hasUnavailable ||
      response.totalPendingActions !== knownTotal
    ) {
      return false;
    }
  }

  if (
    response.totalPendingActions !== null &&
    response.totalPendingActions !== knownTotal
  ) {
    return false;
  }

  return true;
}
