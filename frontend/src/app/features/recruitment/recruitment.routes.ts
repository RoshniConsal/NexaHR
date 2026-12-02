import { Routes } from '@angular/router';
import { vacancyNavigationGuard } from './vacancies/vacancy-navigation.guard';
import { roleGuard } from '../../core/auth/role.guard';

export const RECRUITMENT_ROUTES: Routes = [
  {
    path: 'recruitment',
    canActivate: [roleGuard('HRManager', 'CEO')],
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'vacancies',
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
        canDeactivate: [vacancyNavigationGuard],
        loadComponent: () => import('./vacancies/vacancy-details').then((m) => m.VacancyDetails),
      },
      {
        path: 'vacancies',
        title: 'Vacancies | HR360',
        loadComponent: () => import('./vacancies/vacancy-list').then((m) => m.VacancyList),
      },
    ],
  },
];
