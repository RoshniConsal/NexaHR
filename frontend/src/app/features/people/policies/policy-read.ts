import { HttpErrorResponse } from '@angular/common/http';
import { ParamMap } from '@angular/router';
import { Observable, catchError, map, of, startWith } from 'rxjs';
import { PolicyResult, PolicyVersionSummary } from './policy.models';

export type PolicyRead<T> = { state: 'loading' } | { state: 'ready'; data: T } |
  { state: 'error'; message: string };

const maxInt = 2147483647;

export function positiveInt(value: string | null): number | null {
  if (!value || /[^0-9]/.test(value)) return null;
  const parsed = Number(value);
  return parsed >= 1 && parsed <= maxInt ? parsed : null;
}

export function policyQuery(params: ParamMap) {
  const size = positiveInt(params.get('pageSize'));
  const pageSize = size && size <= 100 ? size : 20;
  const requestedPage = positiveInt(params.get('page')) ?? 1;
  const page = (requestedPage - 1) * pageSize <= maxInt ? requestedPage : 1;
  return { search: params.get('search')?.trim().slice(0, 200) || undefined, page, pageSize };
}

export function acknowledgement(item: Pick<PolicyVersionSummary, 'isAcknowledged' | 'requiresAcknowledgement'>): string {
  if (item.isAcknowledged) return 'Acknowledged';
  return item.requiresAcknowledgement ? 'Policy requires acknowledgement' : 'No acknowledgement required';
}

export function policyRead<T>(request: Observable<PolicyResult<T>>): Observable<PolicyRead<T>> {
  const failure = (status?: number | string): PolicyRead<T> => {
    switch (status) {
      case 0: return { state: 'error', message: 'Unable to connect. Check your connection and try again.' };
      case 400:
      case 'ValidationError': return { state: 'error', message: 'Check the policy link or search filters.' };
      case 401: return { state: 'error', message: 'Sign in to view policies.' };
      case 403:
      case 'Forbidden': return { state: 'error', message: 'You do not have access to this policy information.' };
      case 404:
      case 'NotFound': return { state: 'error', message: 'This policy or published version is unavailable.' };
      default: return { state: 'error', message: 'Policy information could not be loaded. Try again.' };
    }
  };
  return request.pipe(
    map((result): PolicyRead<T> => result?.success && result.data != null
      ? { state: 'ready', data: result.data } : failure(result?.code)),
    catchError((error: unknown) => of(failure(error instanceof HttpErrorResponse ? error.status : undefined))),
    startWith<PolicyRead<T>>({ state: 'loading' }),
  );
}
