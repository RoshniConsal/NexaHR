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
  readonly destination: string;
}

export const ROLE_ACTIONS:
  Readonly<Record<AppRole, readonly PendingActionDefinition[]>> = {
  CEO: [
    {
      key: 'vacancy_approvals',
      destination: '/workspace/recruitment/vacancies',
      label: 'Vacancies awaiting approval',
      description: 'Vacancies requiring executive approval',
    },
    {
      key: 'leave_approvals',
      destination: '/workspace/time-leave/leave-approvals',
      label: 'HR leave and cancellation approvals',
      description: 'HR requests requiring independent approval',
    },
    {
      key: 'attendance_corrections',
      destination: '/workspace/time-leave/attendance-corrections',
      label: 'HR attendance corrections',
      description: 'HR corrections requiring independent review',
    },
  ],

  HRManager: [
    {
      key: 'application_reviews',
      destination: '/workspace/recruitment/applications',
      label: 'Applications awaiting review',
      description: 'Candidate applications requiring review',
    },
    {
      key: 'employee_activations',
      destination: '/workspace/people/offers',
      label: 'Accepted offers awaiting activation',
      description: 'Accepted offers requiring employee activation',
    },
    {
      key: 'onboarding_tasks',
      destination: '/workspace/people/onboarding',
      label: 'Pending HR onboarding tasks',
      description: 'Onboarding tasks requiring HR action',
    },
    {
      key: 'missing_clock_outs',
      destination: '/workspace/time-leave/attendance',
      label: 'My missing clock-outs',
      description: 'Your previous incomplete attendance sessions',
    },
    {
      key: 'interview_actions',
      destination: '/workspace/people/interviews',
      label: 'Pending interview actions',
      description: 'Interviews requiring HR action',
    },
    {
      key: 'leave_approvals',
      destination: '/workspace/time-leave/leave-approvals',
      label: 'Leave and cancellation approvals',
      description: 'Requests awaiting your approval',
    },
    {
      key: 'attendance_corrections',
      destination: '/workspace/time-leave/attendance-corrections',
      label: 'Attendance corrections',
      description: 'Corrections awaiting your review',
    },
  ],

  Employee: [
    {
      key: 'onboarding_tasks',
      destination: '/workspace/people/onboarding',
      label: 'My pending onboarding tasks',
      description: 'Your assigned onboarding tasks',
    },
    {
      key: 'missing_clock_outs',
      destination: '/workspace/time-leave/attendance',
      label: 'My missing clock-outs',
      description: 'Your previous incomplete attendance sessions',
    },
  ],

  Candidate: [
    {
      key: 'offer_responses',
      destination: '/workspace/people/offers',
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
