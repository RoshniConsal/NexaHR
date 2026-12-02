import { RECRUITMENT_ROUTES } from '../../features/recruitment/recruitment.routes';
import { Routes } from '@angular/router';
import { APP_ROLES } from '../auth/auth.models';
import { roleGuard } from '../auth/role.guard';

export const WORKSPACE_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'overview',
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

  {
    path: '**',
    loadComponent: () => import('./workspace-not-found').then((m) => m.WorkspaceNotFound),
  },
];
