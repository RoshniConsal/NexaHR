import { Routes } from '@angular/router';

export const PUBLIC_JOB_ROUTES: Routes = [
  {
    path: 'careers',
    pathMatch: 'full',
    title: 'Careers | HR360',
    loadComponent: () => import('./careers').then((module) => module.Careers),
  },
  {
    path: 'careers/:jobId',
    title: 'Job details | HR360',
    loadComponent: () => import('./job-details').then((module) => module.JobDetails),
  },
];
