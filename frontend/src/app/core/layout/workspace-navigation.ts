import { icons } from '../ui/icon-paths';
import { APP_ROLES, AppRole } from '../auth/auth.models';

const navigationGroups = ['Workspace', 'Recruitment', 'Time & leave', 'Administration', 'Integrations'] as const;
type NavigationGroup = typeof navigationGroups[number];

export interface WorkspaceNavigationItem {
  readonly group: NavigationGroup;
  readonly icon: keyof typeof icons;
  readonly label: string;
  readonly path: string;
  readonly roles: readonly AppRole[];
  readonly exact: boolean;
}

export const WORKSPACE_NAVIGATION: readonly WorkspaceNavigationItem[] = [
  {
    group: 'Workspace',
    icon: 'dashboard',
    label: 'Dashboard',
    path: '/workspace/dashboard',
    roles: APP_ROLES,
    exact: true,
  },
  {
    group: 'Recruitment',
    icon: 'briefcase',
    label: 'Vacancy Management',
    path: '/workspace/recruitment/vacancies',
    roles: ['HRManager'],
    exact: false,
  },
  {
    group: 'Recruitment',
    icon: 'document',
    label: 'Applications',
    path: '/workspace/recruitment/applications',
    roles: ['HRManager'],
    exact: false,
  },
  {
    group: 'Recruitment',
    icon: 'check',
    label: 'Vacancy Approvals',
    path: '/workspace/recruitment/vacancies',
    roles: ['CEO'],
    exact: false,
  },

  {
    group: 'Workspace',
    icon: 'overview',
    label: 'Overview',
    path: '/workspace/overview',
    roles: APP_ROLES,
    exact: true,
  },
  {
    group: 'Workspace',
    icon: 'people',
    label: 'People',
    path: '/workspace/people',
    roles: APP_ROLES,
    exact: false,
  },
  {
    group: 'Workspace',
    icon: 'overview',
    label: 'Reports',
    path: '/workspace/reports',
    roles: ['HRManager', 'CEO'],
    exact: false,
  },
  {
    group: 'Recruitment',
    icon: 'document',
    label: 'My CV',
    path: '/workspace/recruitment/my-cv',
    roles: ['Candidate'],
    exact: true,
  },
  {
    group: 'Recruitment',
    icon: 'document',
    label: 'My Applications',
    path: '/workspace/recruitment/my-applications',
    roles: ['Candidate'],
    exact: false,
  },
  {
    group: 'Recruitment',
    icon: 'briefcase',
    label: 'Browse jobs',
    path: '/careers',
    roles: ['Candidate'],
    exact: false,
  },
  {
    group: 'Workspace',
    icon: 'user',
    label: 'My Profile',
    path: '/workspace/profile',
    roles: APP_ROLES,
    exact: true,
  },
  {
    group: 'Workspace',
    icon: 'bell',
    label: 'Notifications',
    path: '/workspace/notifications',
    roles: APP_ROLES,
    exact: true,
  },
  {
    group: 'Administration',
    icon: 'building',
    label: 'Company Settings',
    path: '/workspace/administration/company-settings',
    roles: APP_ROLES,
    exact: true,
  },
  {
    group: 'Administration',
    icon: 'building',
    label: 'Departments',
    path: '/workspace/administration/departments',
    roles: ['HRManager'],
    exact: true,
  },
  {
    group: 'Administration',
    icon: 'user',
    label: 'Accounts',
    path: '/workspace/administration/accounts',
    roles: ['HRManager'],
    exact: true,
  },
  {
    group: 'Administration',
    icon: 'people',
    label: 'Invitations',
    path: '/workspace/administration/invitations',
    roles: ['HRManager'],
    exact: true,
  },
  {
    group: 'Administration',
    icon: 'shield',
    label: 'Audit Events',
    path: '/workspace/administration/audit-events',
    roles: ['CEO', 'HRManager'],
    exact: true,
  },
  {
    group: 'Administration',
    icon: 'shield',
    label: 'Processing Policy',
    path: '/workspace/administration/processing-policy',
    roles: APP_ROLES,
    exact: true,
  },
  {
    group: 'Time & leave',
    icon: 'clock',
    label: 'My Attendance',
    path: '/workspace/time-leave/attendance',
    roles: ['HRManager', 'Employee'],
    exact: true,
  },
  {
    group: 'Time & leave',
    icon: 'calendar',
    label: 'Team Today',
    path: '/workspace/time-leave/team-today',
    roles: ['HRManager'],
    exact: true,
  },
  {
    group: 'Time & leave',
    icon: 'check',
    label: 'Attendance Corrections',
    path: '/workspace/time-leave/attendance-corrections',
    roles: ['HRManager', 'Employee', 'CEO'],
    exact: true,
  },
  {
    group: 'Time & leave',
    icon: 'calendar',
    label: 'Work Calendar',
    path: '/workspace/time-leave/work-calendar',
    roles: ['HRManager', 'Employee', 'CEO'],
    exact: true,
  },
  {
    group: 'Time & leave',
    icon: 'calendar',
    label: 'Leave Types',
    path: '/workspace/time-leave/leave-types',
    roles: ['HRManager'],
    exact: true,
  },
  {
    group: 'Time & leave',
    icon: 'calendar',
    label: 'Leave Balances',
    path: '/workspace/time-leave/leave-balances',
    roles: ['HRManager'],
    exact: true,
  },
  {
    group: 'Time & leave',
    icon: 'calendar',
    label: 'My Leave Balance',
    path: '/workspace/time-leave/leave-balances',
    roles: ['Employee'],
    exact: true,
  },
  {
    group: 'Time & leave',
    icon: 'calendar',
    label: 'My Leave Requests',
    path: '/workspace/time-leave/leave-requests',
    roles: ['HRManager', 'Employee'],
    exact: true,
  },
  {
    group: 'Time & leave',
    icon: 'check',
    label: 'Leave Approvals',
    path: '/workspace/time-leave/leave-approvals',
    roles: ['HRManager', 'CEO'],
    exact: true,
  },
  {
    group: 'Integrations',
    icon: 'link',
    label: 'Jira Tasks',
    path: '/workspace/jira/tasks',
    roles: ['HRManager'],
    exact: true,
  },
  {
    group: 'Integrations',
    icon: 'link',
    label: 'My Jira Tasks',
    path: '/workspace/jira/tasks',
    roles: ['Employee'],
    exact: true,
  },
  {
    group: 'Integrations',
    icon: 'link',
    label: 'Jira Connection',
    path: '/workspace/jira/connection',
    roles: ['HRManager'],
    exact: true,
  },
  {
    group: 'Integrations',
    icon: 'link',
    label: 'Jira Employee Mappings',
    path: '/workspace/jira/mappings',
    roles: ['HRManager'],
    exact: true,
  },
  {
    group: 'Workspace',
    icon: 'help',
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

export function groupWorkspaceNavigation(items: readonly WorkspaceNavigationItem[]) {
  return navigationGroups
    .map(label => ({ label, items: items.filter(item => item.group === label) }))
    .filter(group => group.items.length > 0);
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
