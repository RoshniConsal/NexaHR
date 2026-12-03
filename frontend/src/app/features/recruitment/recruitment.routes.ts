import { Routes } from '@angular/router';
import { hrApplicationNavigationGuard } from './applications/hr-application-navigation.guard';
import { inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { applicationDetailsNavigationGuard } from './applications/application-details-navigation.guard';
import { applicationNavigationGuard } from './applications/application-navigation.guard';
import { cvNavigationGuard } from './cv-documents/cv-navigation.guard';
import { vacancyNavigationGuard } from './vacancies/vacancy-navigation.guard';
import { roleGuard } from '../../core/auth/role.guard';
import { aiAnalysisNavigationGuard } from './ai-analysis/ai-analysis-navigation.guard';
import { matchingNavigationGuard } from './matching/matching-navigation.guard';
import { cvReviewWorkspaceNavigationGuard } from './cv-review/cv-review-workspace-navigation.guard';

export const RECRUITMENT_ROUTES: Routes = [
  {
    path: 'recruitment',
    canActivate: [roleGuard('HRManager', 'CEO', 'Candidate')],
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () =>
          inject(AuthService).profile()?.role === 'Candidate' ? 'my-cv' : 'vacancies',
      },
      {
        path: 'my-cv',
        title: 'My CV | HR360',
        canActivate: [roleGuard('Candidate')],
        canDeactivate: [cvNavigationGuard],
        loadComponent: () => import('./cv-documents/my-cv').then((m) => m.MyCv),
      },
      {
        path: 'my-applications/:applicationId',
        title: 'Application details | HR360',
        canActivate: [roleGuard('Candidate')],
        canDeactivate: [applicationDetailsNavigationGuard],
        loadComponent: () =>
          import('./applications/application-details').then((m) => m.ApplicationDetails),
      },
      {
        path: 'my-applications',
        title: 'My Applications | HR360',
        canActivate: [roleGuard('Candidate')],
        loadComponent: () => import('./applications/my-applications').then((m) => m.MyApplications),
      },
      {
        path: 'apply/:jobId',
        title: 'Apply for a job | HR360',
        canActivate: [roleGuard('Candidate')],
        canDeactivate: [applicationNavigationGuard],
        loadComponent: () =>
          import('./applications/application-create').then((m) => m.ApplicationCreate),
      },
      {
        path: 'applications/:applicationId/cv-review',
        title: 'CV Review | HR360',
        canActivate: [roleGuard('HRManager')],
        canDeactivate: [cvReviewWorkspaceNavigationGuard],
        loadComponent: () =>
          import('./cv-review/cv-review-workspace').then((m) => m.CvReviewWorkspace),
      },
      {
        path: 'applications/:applicationId/matching',
        title: 'Matching | HR360',
        canActivate: [roleGuard('HRManager')],
        canDeactivate: [matchingNavigationGuard],
        loadComponent: () =>
          import('./matching/matching-workspace').then((m) => m.MatchingWorkspace),
      },
      {
        path: 'skill-catalogue',
        title: 'Skill catalogue | HR360',
        canActivate: [roleGuard('HRManager')],
        canDeactivate: [matchingNavigationGuard],
        loadComponent: () =>
          import('./matching/skill-catalogue-workspace').then((m) => m.SkillCatalogueWorkspace),
      },
      {
        path: 'applications/:applicationId/ai-analysis',
        title: 'AI analysis | HR360',
        canActivate: [roleGuard('HRManager')],
        canDeactivate: [aiAnalysisNavigationGuard],
        loadComponent: () =>
          import('./ai-analysis/ai-analysis-workspace').then((m) => m.AiAnalysisWorkspace),
      },
      {
        path: 'applications/:applicationId',
        title: 'Application details | HR360',
        canActivate: [roleGuard('HRManager')],
        canDeactivate: [hrApplicationNavigationGuard],
        loadComponent: () =>
          import('./applications/hr-application-details').then((m) => m.HrApplicationDetails),
      },
      {
        path: 'applications',
        title: 'Applications | HR360',
        canActivate: [roleGuard('HRManager')],
        loadComponent: () =>
          import('./applications/hr-application-list').then((m) => m.HrApplicationList),
      },
      {
        path: 'vacancies/new',
        title: 'Create vacancy | HR360',
        canDeactivate: [vacancyNavigationGuard],
        canActivate: [roleGuard('HRManager')],
        loadComponent: () => import('./vacancies/vacancy-create').then((m) => m.VacancyCreate),
      },
      {
        path: 'vacancies/:vacancyId/edit',
        title: 'Edit vacancy | HR360',
        canDeactivate: [vacancyNavigationGuard],
        canActivate: [roleGuard('HRManager')],
        loadComponent: () => import('./vacancies/vacancy-create').then((m) => m.VacancyCreate),
      },
      {
        path: 'vacancies/:vacancyId',
        title: 'Vacancy details | HR360',
        canActivate: [roleGuard('HRManager', 'CEO')],
        canDeactivate: [vacancyNavigationGuard],
        loadComponent: () => import('./vacancies/vacancy-details').then((m) => m.VacancyDetails),
      },
      {
        path: 'vacancies',
        title: 'Vacancies | HR360',
        canActivate: [roleGuard('HRManager', 'CEO')],
        loadComponent: () => import('./vacancies/vacancy-list').then((m) => m.VacancyList),
      },
    ],
  },
];
