import { Routes } from '@angular/router';

export const ACCESS_ROUTES: Routes = [
  {
    path: 'candidate-signup',
    title: 'Candidate Sign Up | HR360',
    loadComponent: () =>
      import('./pages/candidate-signup/candidate-signup')
        .then((module) => module.CandidateSignup),
  },
];
