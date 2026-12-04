import { HttpErrorResponse } from '@angular/common/http';
import { ParamMap } from '@angular/router';
import { Observable, catchError, map, of, startWith } from 'rxjs';
import { OfferLifecycleAction, OfferStatus } from './offer.models';

export const offerStatuses: Readonly<Record<OfferStatus, string>> = {
  AwaitingResponse: 'Awaiting response',
  Accepted: 'Accepted',
  Declined: 'Declined',
  Expired: 'Expired',
  Withdrawn: 'Withdrawn',
  Superseded: 'Superseded',
  ApplicationWithdrawn: 'Application withdrawn',
};
export const statuses: readonly OfferStatus[] = [
  'AwaitingResponse', 'Accepted', 'Declined', 'Expired', 'Withdrawn', 'Superseded', 'ApplicationWithdrawn',
];
export const offerActions: Readonly<Record<OfferLifecycleAction, string>> = {
  Issued: 'Offer issued',
  Accepted: 'Offer accepted',
  Declined: 'Offer declined',
  Expired: 'Offer expired',
  Withdrawn: 'Offer withdrawn',
  Superseded: 'Offer superseded',
  InvalidatedByApplicationWithdrawal: 'Offer invalidated by application withdrawal',
};
const maxInt32 = 2147483647;

export function offerGuid(value: string | null): string | undefined {
  return value && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
    && value !== '00000000-0000-0000-0000-000000000000' ? value : undefined;
}

export function positiveInt32(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const number = Number(value);
  return number >= 1 && number <= maxInt32 ? number : undefined;
}

function isOfferStatus(value: string | null): value is OfferStatus {
  return value !== null && Object.hasOwn(offerStatuses, value);
}

export function offerListQuery(params: ParamMap) {
  const requestedSize = positiveInt32(params.get('pageSize'));
  const pageSize = requestedSize && requestedSize <= 100 ? requestedSize : 20;
  const requestedPage = positiveInt32(params.get('page')) ?? 1;
  const page = (requestedPage - 1) * pageSize <= maxInt32 ? requestedPage : 1;
  const status = params.get('status');
  return {
    applicationId: offerGuid(params.get('applicationId')),
    vacancyId: offerGuid(params.get('vacancyId')),
    status: isOfferStatus(status) ? status : undefined,
    page,
    pageSize,
  };
}

const timestamp = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short',
});
const calendarDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'medium' });

export function offerTimestamp(value: string): string {
  return timestamp.format(new Date(value));
}

/** Format the original calendar day without applying the viewer's time zone. */
export function offerDate(value: string): string {
  return calendarDate.format(new Date(value + 'T00:00:00Z'));
}

type OfferView<T> =
  | { state: 'loading' }
  | { state: 'ready'; data: T }
  | { state: 'error'; message: string };

type OfferResource = 'list' | 'details' | 'issue';

function errorMessage(error: unknown, resource: OfferResource): string {
  const status = error instanceof HttpErrorResponse ? error.status : 500;
  switch (status) {
    case 0: return 'Unable to connect. Check your connection and try again.';
    case 400: return 'The request is invalid. Check the offer link or filters.';
    case 401: return 'Your session has ended. Sign in to continue.';
    case 403: return 'You do not have access to this offer information.';
    case 404:
      if (resource === 'issue') return 'The application or related vacancy or offer context could not be found.';
      return resource === 'details' ? 'Offer or version not found.' : 'The offer list could not be found.';
    case 409: return 'The offer data changed or is temporarily inconsistent. Try again to load the latest information.';
    default: return 'Offer information could not be loaded. Please try again.';
  }
}

export function offerView<T>(
  request: Observable<T>,
  resource: OfferResource,
): Observable<OfferView<T>> {
  return request.pipe(
    map((data): OfferView<T> => data == null
      ? { state: 'error', message: errorMessage(null, resource) }
      : { state: 'ready', data }),
    catchError((error: unknown) => of<OfferView<T>>({ state: 'error', message: errorMessage(error, resource) })),
    startWith<OfferView<T>>({ state: 'loading' }),
  );
}

export function offerMutationError(error: unknown, resource: 'details' | 'issue' = 'details'): { message: string; conflict: boolean } {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 409) return {
      message: 'The record or its eligibility may have changed. Reload current data before submitting again.',
      conflict: true,
    };
    if (error.status === 400) return { message: 'The offer could not be saved. Check the form values and try again.', conflict: false };
  }
  return { message: errorMessage(error, resource), conflict: false };
}
