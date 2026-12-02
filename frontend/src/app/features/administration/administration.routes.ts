import type { Routes } from '@angular/router';
import { roleGuard } from '../../core/auth/role.guard';

export const ADMINISTRATION_ROUTES: Routes = [
  {
    path: 'administration/accounts',
    title: 'Accounts | HR360',
    canActivate: [roleGuard('HRManager')],
    loadComponent: () =>
      import('./pages/accounts/accounts')
        .then(m => m.Accounts),
  },
  {
    path: 'administration/invitations',
    title: 'Invitations | HR360',
    canActivate: [roleGuard('HRManager')],
    loadComponent: () =>
      import('./pages/invitations/invitations')
        .then(m => m.Invitations),
  },
];
