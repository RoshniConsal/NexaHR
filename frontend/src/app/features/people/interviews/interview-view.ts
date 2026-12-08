import { HttpErrorResponse } from '@angular/common/http';
import { Observable, catchError, map, of, startWith } from 'rxjs';
import { InterviewOperationResult } from './interview.models';

type InterviewView<T> =
  | { state: 'loading' }
  | { state: 'ready'; data: T }
  | { state: 'error'; message: string };

function errorMessage(code: number | string): string {
  switch (code) {
    case 0: return 'Unable to connect. Check your connection and try again.';
    case 400:
    case 'ValidationError': return 'The request is invalid. Check the interview link or filters.';
    case 401: return 'Your session has ended. Sign in to continue.';
    case 403:
    case 'Forbidden': return 'You do not have access to these interviews.';
    case 404:
    case 'NotFound': return 'Interview not found.';
    case 409:
    case 'Conflict': return 'The interview data changed. Try again to load the latest information.';
    default: return 'Interview information could not be loaded. Please try again.';
  }
}

export function interviewView<T>(
  request: Observable<InterviewOperationResult<T>>,
): Observable<InterviewView<T>> {
  return request.pipe(
    map((result): InterviewView<T> => result?.success && result.data != null
      ? { state: 'ready', data: result.data }
      : { state: 'error', message: errorMessage(result?.code ?? 500) }),
    catchError((error: unknown) => of<InterviewView<T>>({
      state: 'error',
      message: errorMessage(error instanceof HttpErrorResponse ? error.status : 500),
    })),
    startWith<InterviewView<T>>({ state: 'loading' }),
  );
}

export function guid(value: string | null): string | undefined {
  return value && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
    && value !== '00000000-0000-0000-0000-000000000000' ? value : undefined;
}

const date = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo', dateStyle: 'medium',
});
const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo', hour: '2-digit', minute: '2-digit',
});

export function colomboDate(value: string): string {
  return date.format(new Date(value));
}

export function colomboTime(value: string): string {
  return time.format(new Date(value));
}

export function httpsMeetingUrl(value: string): string | null {
  if (!/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function interviewMutationError(error: unknown): { message: string; conflict: boolean } {
  const status = error instanceof HttpErrorResponse ? error.status : error;
  switch (status) {
    case 409:
    case 'Conflict':
      return {
        message: 'The record may have changed, the schedule may overlap, or the action may no longer be available. Reload the latest data before submitting again.',
        conflict: true,
      };
    case 400:
    case 'ValidationError':
      return { message: 'The interview could not be saved. Check the form values and try again.', conflict: false };
    default:
      return {
        message: errorMessage(typeof status === 'number' || typeof status === 'string' ? status : 500),
        conflict: false,
      };
  }
}
