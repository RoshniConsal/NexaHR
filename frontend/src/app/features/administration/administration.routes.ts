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
  {
    path: 'administration/company-settings',
    title: 'Company settings | HR360',
    canActivate: [
      roleGuard('CEO', 'HRManager', 'Employee', 'Candidate'),
    ],
    loadComponent: () =>
      import('./pages/company-settings/company-settings')
        .then(m => m.CompanySettings),
  },
  {
    path: 'support',
    title: 'Help & support | HR360',
    canActivate: [
      roleGuard('CEO', 'HRManager', 'Employee', 'Candidate'),
    ],
    loadComponent: () =>
      import('./pages/support-contact/support-contact')
        .then(m => m.SupportContact),
  },
  {
    path: 'administration/departments',
    title: 'Departments | HR360',
    canActivate: [roleGuard('HRManager')],
    loadComponent: () =>
      import('./pages/departments/departments')
        .then(m => m.Departments),
  },
  {
    path: 'administration/audit-events',
    title: 'Audit events | HR360',
    canActivate: [roleGuard('CEO', 'HRManager')],
    loadComponent: () =>
      import('./pages/audit-events/audit-events')
        .then(m => m.AuditEvents),
  },

  {
    path: 'administration/processing-policy',
    canActivate: [
      roleGuard('CEO', 'HRManager', 'Employee', 'Candidate'),
    ],
    loadComponent: () =>
      import('./pages/processing-policy/processing-policy')
        .then(m => m.ProcessingPolicy),
  },
  {
    path: 'administration/retention-management',
    canActivate: [roleGuard('HRManager')],
    loadComponent: () =>
      import('./pages/retention-management/retention-management')
        .then(m => m.RetentionManagement),
  },
  {
    path: 'administration/legal-holds',
    canActivate: [roleGuard('HRManager')],
    loadComponent: () =>
      import('./pages/legal-holds/legal-holds')
        .then(m => m.LegalHolds),
  },
];
