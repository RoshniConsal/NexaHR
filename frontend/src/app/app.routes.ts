import { ACCESS_ROUTES } from './features/access/access.routes';
import { WORKSPACE_ROUTES } from './core/layout/workspace.routes';
import { PUBLIC_JOB_ROUTES } from './features/recruitment/public-jobs/public-jobs.routes';
import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  ...PUBLIC_JOB_ROUTES,
  ...ACCESS_ROUTES,
  {
    path: 'login',
    loadComponent: () => import('./core/auth/pages/login').then((m) => m.Login),
  },
  {
    path: 'workspace',
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: WORKSPACE_ROUTES,
    loadComponent: () => import('./core/layout/workspace').then((m) => m.Workspace),
  },
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  { path: '**', redirectTo: 'login' },
];
