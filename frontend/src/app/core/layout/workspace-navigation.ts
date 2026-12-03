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
