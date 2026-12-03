import { APP_ROLES, AppRole } from '../auth/auth.models';

export interface WorkspaceNavigationItem {
  readonly label: string;
  readonly path: string;
  readonly roles: readonly AppRole[];
  readonly exact: boolean;
}

export const WORKSPACE_NAVIGATION: readonly WorkspaceNavigationItem[] = [
  {
    label: 'Dashboard',
    path: '/workspace/dashboard',
    roles: APP_ROLES,
    exact: true,
  },
  {
    label: 'Vacancy Management',
    path: '/workspace/recruitment/vacancies',
    roles: ['HRManager'],
    exact: false,
  },
  {
    label: 'Applications',
    path: '/workspace/recruitment/applications',
    roles: ['HRManager'],
    exact: false,
  },
  {
    label: 'Vacancy Approvals',
    path: '/workspace/recruitment/vacancies',
    roles: ['CEO'],
    exact: false,
  },

  {
    label: 'Overview',
    path: '/workspace/overview',
    roles: APP_ROLES,
    exact: true,
  },
  {
    label: 'People',
    path: '/workspace/people',
    roles: APP_ROLES,
    exact: false,
  },
  {
    label: 'Reports',
    path: '/workspace/reports',
    roles: ['HRManager', 'CEO'],
    exact: false,
  },
  {
    label: 'My CV',
    path: '/workspace/recruitment/my-cv',
    roles: ['Candidate'],
    exact: true,
  },
  {
    label: 'My Applications',
    path: '/workspace/recruitment/my-applications',
    roles: ['Candidate'],
    exact: false,
  },
  {
    label: 'Browse jobs',
    path: '/careers',
    roles: ['Candidate'],
    exact: false,
  },
  {
    label: 'My Profile',
    path: '/workspace/profile',
    roles: APP_ROLES,
    exact: true,
  },
  {
    label: 'Notifications',
    path: '/workspace/notifications',
    roles: APP_ROLES,
    exact: true,
  },
  {
    label: 'Company Settings',
    path: '/workspace/administration/company-settings',
    roles: APP_ROLES,
    exact: true,
  },
  {
    label: 'Departments',
    path: '/workspace/administration/departments',
    roles: ['HRManager'],
    exact: true,
  },
  {
    label: 'Accounts',
    path: '/workspace/administration/accounts',
    roles: ['HRManager'],
    exact: true,
  },
  {
    label: 'Invitations',
    path: '/workspace/administration/invitations',
    roles: ['HRManager'],
    exact: true,
  },
  {
    label: 'Audit Events',
    path: '/workspace/administration/audit-events',
    roles: ['CEO', 'HRManager'],
    exact: true,
  },
  {
    label: 'Processing Policy',
    path: '/workspace/administration/processing-policy',
    roles: APP_ROLES,
    exact: true,
  },
  {
    label: 'My Attendance',
    path: '/workspace/time-leave/attendance',
    roles: ['HRManager', 'Employee'],
    exact: true,
  },
  {
    label: 'Team Today',
    path: '/workspace/time-leave/team-today',
    roles: ['HRManager'],
    exact: true,
  },
  {
    label: 'Attendance Corrections',
    path: '/workspace/time-leave/attendance-corrections',
    roles: ['HRManager', 'Employee', 'CEO'],
    exact: true,
  },
  {
    label: 'Work Calendar',
    path: '/workspace/time-leave/work-calendar',
    roles: ['HRManager', 'Employee', 'CEO'],
    exact: true,
  },
  {
    label: 'Leave Types',
    path: '/workspace/time-leave/leave-types',
    roles: ['HRManager'],
    exact: true,
  },
  {
    label: 'Leave Balances',
    path: '/workspace/time-leave/leave-balances',
    roles: ['HRManager'],
    exact: true,
  },
  {
    label: 'My Leave Balance',
    path: '/workspace/time-leave/leave-balances',
    roles: ['Employee'],
    exact: true,
  },
  {
    label: 'My Leave Requests',
    path: '/workspace/time-leave/leave-requests',
    roles: ['HRManager', 'Employee'],
    exact: true,
  },
  {
    label: 'Leave Approvals',
    path: '/workspace/time-leave/leave-approvals',
    roles: ['HRManager', 'CEO'],
    exact: true,
  },
  {
    label: 'Jira Tasks',
    path: '/workspace/jira/tasks',
    roles: ['HRManager'],
    exact: true,
  },
  {
    label: 'My Jira Tasks',
    path: '/workspace/jira/tasks',
    roles: ['Employee'],
    exact: true,
  },
  {
    label: 'Jira Connection',
    path: '/workspace/jira/connection',
    roles: ['HRManager'],
    exact: true,
  },
  {
    label: 'Jira Employee Mappings',
    path: '/workspace/jira/mappings',
    roles: ['HRManager'],
    exact: true,
  },
  {
    label: 'Help & Support',
    path: '/workspace/support',
    roles: APP_ROLES,
    exact: true,
  },
];

export function navigationForRole(role: AppRole | null): readonly WorkspaceNavigationItem[] {
  if (!role) return [];

  return WORKSPACE_NAVIGATION.filter((item) => item.roles.includes(role));
}

export function roleLabel(role: AppRole): string {
  return role === 'HRManager' ? 'HR Manager' : role;
}

export function accountInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'HR'
  );
}
