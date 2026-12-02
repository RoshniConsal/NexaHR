import { APP_ROLES, AppRole } from '../auth/auth.models';

export interface WorkspaceNavigationItem {
  readonly label: string;
  readonly path: string;
  readonly roles: readonly AppRole[];
  readonly exact: boolean;
}

export const WORKSPACE_NAVIGATION: readonly WorkspaceNavigationItem[] = [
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
