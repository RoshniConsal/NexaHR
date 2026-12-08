import { HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, map, of, startWith } from 'rxjs';
import { EmployeeApiService } from '../employees/employee-api.service';
import { detailedEmployee } from '../employees/employee-view';

export type ReadState<T> = { state: 'loading' } | { state: 'ready'; data: T } |
  { state: 'error'; message: string };

export function onboardingRead<T>(request: Observable<T>): Observable<ReadState<T>> {
  return request.pipe(
    map((data): ReadState<T> => ({ state: 'ready', data })),
    catchError((error: unknown) => {
      const status = error instanceof HttpErrorResponse ? error.status : undefined;
      const message = (() => {
        switch (status) {
          case 0: return 'Unable to connect. Check your connection and try again.';
          case 400: return 'Check the selected filters or employee link.';
          case 401: return 'Sign in to continue.';
          case 403: return 'You do not have access to this onboarding information.';
          case 404: return 'Employee onboarding was not found.';
          case 409: return 'Employee onboarding is temporarily unavailable. Try again.';
          default: return 'Onboarding information could not be loaded. Try again.';
        }
      })();
      return of<ReadState<T>>({ state: 'error', message });
    }),
    startWith<ReadState<T>>({ state: 'loading' }),
  );
}

export function ownOnboardingEmployee(api: EmployeeApiService, userId: string) {
  return api.list({ isActive: true }).pipe(map((response) => {
    if (!response.success || !response.data) throw new Error('Employee lookup failed');
    return response.data.items.find((item) => detailedEmployee(item) && item.isActive && item.userId === userId);
  }));
}
