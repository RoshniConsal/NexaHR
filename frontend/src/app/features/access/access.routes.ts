import { Routes } from '@angular/router';

export const ACCESS_ROUTES: Routes = [
  {
    path: 'candidate-signup',
    title: 'Candidate Sign Up | HR360',
    loadComponent: () =>
      import('./pages/candidate-signup/candidate-signup')
        .then((module) => module.CandidateSignup),
  },
  {
    path: 'verify-email',
    title: 'Verify Email | HR360',
    loadComponent: () =>
      import('./pages/verify-email/verify-email')
        .then((module) => module.VerifyEmail),
  },
  {
    path: 'resend-verification',
    title: 'Resend Verification | HR360',
    loadComponent: () =>
      import('./pages/resend-verification/resend-verification')
        .then((module) => module.ResendVerification),
  },
  {
    path: 'forgot-password',
    title: 'Forgot Password | HR360',
    loadComponent: () =>
      import('./pages/forgot-password/forgot-password')
        .then((module) => module.ForgotPassword),
  },
  {
    path: 'reset-password',
    title: 'Reset Password | HR360',
    loadComponent: () =>
      import('./pages/reset-password/reset-password')
        .then((module) => module.ResetPassword),
  },
  {
    path: 'accept-invitation',
    title: 'Accept Invitation | HR360',
    loadComponent: () =>
      import('./pages/accept-invitation/accept-invitation')
        .then(m => m.AcceptInvitation),
  },
];
