import { Routes } from '@angular/router';

import { APP_ROLES } from '../../core/auth/auth.models';
import { roleGuard } from '../../core/auth/role.guard';

export const ACCESS_WORKSPACE_ROUTES: Routes = [
  {
    path: 'profile',
    title: 'My Profile | HR360',
    canActivate: [roleGuard(...APP_ROLES)],
    loadComponent: () =>
      import('./pages/my-profile/my-profile')
        .then(module => module.MyProfile),
  },
  {
    path: 'notifications',
    title: 'Notifications | HR360',
    canActivate: [roleGuard(...APP_ROLES)],
    loadComponent: () =>
      import('./pages/notifications/notifications')
        .then(m => m.Notifications),
  },
];
