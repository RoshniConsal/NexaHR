import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  // Never attach HR360 tokens to external URLs.
  if (!request.url.startsWith('/api/v1/')) {
    return next(request);
  }

  const auth = inject(AuthService);
  const router = inject(Router);

  const generation = auth.getSessionGeneration();
  const authenticated = auth.isAuthenticated();

  const redirectToLogin = (): void => {
    void router.navigateByUrl('/login');
  };

  return auth.accessToken().pipe(
    catchError(error => {
      // Refresh failure already clears its own session.
      // Never redirect because of an older session failure.
      if (
        authenticated &&
        !auth.isAuthenticated() &&
        auth.getSessionGeneration() === generation + 1
      ) {
        redirectToLogin();
      }

      return throwError(() => error);
    }),
    switchMap(token => {
      if (auth.getSessionGeneration() !== generation) {
        return throwError(
          () => new Error('Session changed. Please try again.')
        );
      }

      return next(
        token
          ? request.clone({
              setHeaders: { Authorization: `Bearer ${token}` }
            })
          : request
      ).pipe(
        catchError(error => {
          if (
            error instanceof HttpErrorResponse &&
            error.status === 401 &&
            auth.getSessionGeneration() === generation
          ) {
            auth.clear();
            redirectToLogin();
          }

          return throwError(() => error);
        })
      );
    })
  );
};
