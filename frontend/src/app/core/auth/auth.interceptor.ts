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

  return auth.accessToken().pipe(
    switchMap(token => next(
      token
        ? request.clone({
            setHeaders: { Authorization: `Bearer ${token}` }
          })
        : request
    )),
    catchError(error => {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        auth.clear();
        void router.navigateByUrl('/login');
      }

      return throwError(() => error);
    })
  );
};
