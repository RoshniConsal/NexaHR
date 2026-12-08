import type { Routes } from '@angular/router';

import { roleGuard } from '../../core/auth/role.guard';

export const JIRA_ROUTES: Routes = [
  {
    path: 'jira',
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'tasks',
      },
      {
        path: 'tasks',
        canActivate: [roleGuard('HRManager', 'Employee')],
        loadComponent: () =>
          import('./jira-tasks')
            .then(m => m.JiraTasksPage),
      },
      {
        path: 'mappings',
        canActivate: [roleGuard('HRManager')],
        loadComponent: () =>
          import('./jira-mappings')
            .then(m => m.JiraMappingsPage),
      },
      {
        path: 'connection',
        canActivate: [roleGuard('HRManager')],
        loadComponent: () =>
          import('./jira-connection')
            .then(m => m.JiraConnectionPage),
      },
    ],
  },
];
