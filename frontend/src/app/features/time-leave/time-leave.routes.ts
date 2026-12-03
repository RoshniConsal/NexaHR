import type { Routes } from '@angular/router';

import {
  roleGuard,
} from '../../core/auth/role.guard';

export const TIME_LEAVE_ROUTES: Routes = [
  {
    path: 'time-leave',
    children: [
      {
        path: 'leave-approvals',
        canActivate: [roleGuard('HRManager', 'CEO')],
        loadComponent: () =>
          import('./leave-management/leave-approval')
            .then(m => m.LeaveApproval),
      },

      {
        path: 'leave-requests',
        canActivate: [roleGuard('Employee', 'HRManager')],
        loadComponent: () =>
          import('./leave-management/own-leave')
            .then(m => m.OwnLeave),
      },

      {
        path: 'leave-balances',
        canActivate: [roleGuard('HRManager', 'Employee')],
        loadComponent: () =>
          import('./leave-configuration/leave-entitlements')
            .then(m => m.LeaveEntitlements),
      },

      {
        path: 'leave-types',
        canActivate: [roleGuard('HRManager')],
        loadComponent: () =>
          import('./leave-configuration/leave-types')
            .then(m => m.LeaveTypes),
      },

      {
        path: 'work-calendar',
        canActivate: [
          roleGuard('HRManager', 'Employee', 'CEO'),
        ],
        loadComponent: () =>
          import('./work-calendar/work-calendar')
            .then(module => module.WorkCalendarPage),
      },

      {
        path: 'attendance-corrections',
        canActivate: [
          roleGuard('Employee', 'HRManager', 'CEO'),
        ],
        loadComponent: () =>
          import('./attendance-corrections/attendance-corrections')
            .then(module => module.AttendanceCorrections),
      },

      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'work-calendar',
      },
      {
        path: 'team-today',
        canActivate: [roleGuard('HRManager')],
        loadComponent: () =>
          import('./team-today/team-today')
            .then(module => module.TeamToday),
      },
      {
        path: 'attendance',
        canActivate: [
          roleGuard('Employee', 'HRManager'),
        ],
        loadComponent: () =>
          import('./attendance/own-attendance')
            .then(module => module.OwnAttendance),
      },
    ],
  },
];
