import { Routes } from '@angular/router';
import { roleGuard } from '../../core/auth/role.guard';

export const REPORTS_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Reports',
    canActivate: [roleGuard('HRManager', 'CEO')],
    loadComponent: () => import('./reports').then((m) => m.Reports),
  },
];
