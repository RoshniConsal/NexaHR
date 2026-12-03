import { TIME_LEAVE_ROUTES } from '../../features/time-leave/time-leave.routes';
import { JIRA_ROUTES } from '../../features/jira/jira.routes';
import { ACCESS_WORKSPACE_ROUTES } from '../../features/access/access-workspace.routes';
import { ADMINISTRATION_ROUTES } from '../../features/administration/administration.routes';
import { RECRUITMENT_ROUTES } from '../../features/recruitment/recruitment.routes';
import { Routes } from '@angular/router';
import { APP_ROLES } from '../auth/auth.models';
import { roleGuard } from '../auth/role.guard';

export const WORKSPACE_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'dashboard',
  },
  {
    path: 'overview',
    canActivate: [roleGuard(...APP_ROLES)],
    loadComponent: () => import('./workspace-overview').then((m) => m.WorkspaceOverview),
  },
  {
    path: 'access-denied',
    loadComponent: () => import('./access-denied').then((m) => m.AccessDenied),
  },

  // Register member feature routes above the wildcard.

  ...RECRUITMENT_ROUTES,
  ...ACCESS_WORKSPACE_ROUTES,
  ...ADMINISTRATION_ROUTES,
  ...TIME_LEAVE_ROUTES,
  ...JIRA_ROUTES,
  {
    path: 'people',
    loadChildren: () => import('../../features/people/people.routes').then((m) => m.PEOPLE_ROUTES),
  },
  {
    path: 'reports',
    loadChildren: () => import('../../features/reports/reports.routes').then((m) => m.REPORTS_ROUTES),
  },

  {
    path: '**',
    loadComponent: () => import('./workspace-not-found').then((m) => m.WorkspaceNotFound),
  },
];
