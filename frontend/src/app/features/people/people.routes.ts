import { Routes } from '@angular/router';
import { APP_ROLES } from '../../core/auth/auth.models';
import { roleGuard } from '../../core/auth/role.guard';

const interviewGuard = roleGuard('HRManager', 'Candidate', 'Employee');
const employeeGuard = roleGuard('HRManager', 'CEO', 'Employee');
const onboardingGuard = roleGuard('HRManager', 'Employee');
const policyManagementGuard = roleGuard('HRManager');
const policyGuard = roleGuard('HRManager', 'CEO', 'Employee');
const offerGuard = roleGuard('HRManager', 'Candidate', 'Employee');

export const PEOPLE_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'People',
    canActivate: [roleGuard(...APP_ROLES)],
    loadComponent: () => import('./people').then((m) => m.People),
  },
  {
    path: 'interviews',
    pathMatch: 'full',
    title: 'Interviews',
    canActivate: [interviewGuard],
    loadComponent: () => import('./interviews/interview-list').then((m) => m.InterviewList),
  },
  {
    path: 'interviews/:interviewId',
    title: 'Interview details',
    canActivate: [interviewGuard],
    loadComponent: () => import('./interviews/interview-details').then((m) => m.InterviewDetails),
  },
  {
    path: 'applications/:applicationId/interviews/schedule',
    title: 'Schedule interview',
    canActivate: [roleGuard('HRManager')],
    loadComponent: () => import('./interviews/interview-schedule').then((m) => m.InterviewSchedule),
  },
  {
    path: 'offers',
    pathMatch: 'full',
    title: 'Offers',
    canActivate: [offerGuard],
    loadComponent: () => import('./offers/offer-list').then((m) => m.OfferList),
  },
  {
    path: 'offers/:offerId',
    title: 'Offer details',
    canActivate: [offerGuard],
    loadComponent: () => import('./offers/offer-details').then((m) => m.OfferDetails),
  },
  {
    path: 'applications/:applicationId/offers/issue',
    title: 'Issue offer',
    canActivate: [roleGuard('HRManager')],
    loadComponent: () => import('./offers/offer-issue').then((m) => m.OfferIssue),
  },
  {
    path: 'applications/:applicationId/activation',
    title: 'Verify work email',
    canActivate: [roleGuard('HRManager')],
    loadComponent: () => import('./activation/work-email-verification').then((m) => m.WorkEmailVerification),
  },
  {
    path: 'employees',
    pathMatch: 'full',
    title: 'Employees',
    canActivate: [employeeGuard],
    loadComponent: () => import('./employees/employee-directory').then((m) => m.EmployeeDirectory),
  },
  {
    path: 'employees/:employeeId',
    title: 'Employee details',
    canActivate: [employeeGuard],
    loadComponent: () => import('./employees/employee-details').then((m) => m.EmployeeDetails),
  },
  {
    path: 'onboarding',
    pathMatch: 'full',
    title: 'Onboarding',
    canActivate: [onboardingGuard],
    loadComponent: () => import('./onboarding/onboarding-list').then((m) => m.OnboardingList),
  },
  {
    path: 'employees/:employeeId/onboarding',
    title: 'Employee onboarding',
    canActivate: [onboardingGuard],
    loadComponent: () => import('./onboarding/employee-onboarding').then((m) => m.EmployeeOnboarding),
  },
  {
    path: 'policies',
    pathMatch: 'full',
    title: 'HR policies',
    canActivate: [policyGuard],
    loadComponent: () => import('./policies/policy-list').then((m) => m.PolicyList),
  },
  {
    path: 'policies/new',
    pathMatch: 'full',
    title: 'Create policy draft',
    data: { policyMode: 'create' },
    canActivate: [policyManagementGuard],
    loadComponent: () => import('./policies/policy-management').then((m) => m.PolicyManagement),
  },
  {
    path: 'policies/:policyId/draft',
    pathMatch: 'full',
    title: 'Edit policy draft',
    data: { policyMode: 'edit' },
    canActivate: [policyManagementGuard],
    loadComponent: () => import('./policies/policy-management').then((m) => m.PolicyManagement),
  },
  {
    path: 'policies/:policyId/publish',
    pathMatch: 'full',
    title: 'Publish policy',
    data: { policyMode: 'publish' },
    canActivate: [policyManagementGuard],
    loadComponent: () => import('./policies/policy-management').then((m) => m.PolicyManagement),
  },
  {
    path: 'policies/:policyId/versions/:version',
    title: 'Published policy version',
    data: { exactVersion: true },
    canActivate: [policyGuard],
    loadComponent: () => import('./policies/policy-record').then((m) => m.PolicyRecord),
  },
  {
    path: 'policies/:policyId',
    title: 'Policy details',
    canActivate: [policyGuard],
    loadComponent: () => import('./policies/policy-record').then((m) => m.PolicyRecord),
  },
];
