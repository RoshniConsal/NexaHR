import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { map, of, switchMap } from 'rxjs';
import { getInterviewApplication, InterviewApplication } from '../interviews/interview-application';
import { OfferApiService } from '../offers/offer-api.service';
import { OfferDetailsResponse } from '../offers/offer.models';

export interface VerificationContext {
  application: InterviewApplication;
  offer: OfferDetailsResponse | null;
  blocker: string;
}

export function verificationGuid(value: string | null): string | undefined {
  return value && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value) &&
    value !== '00000000-0000-0000-0000-000000000000' ? value.toLowerCase() : undefined;
}

export function readVerificationContext(http: HttpClient, offers: OfferApiService, applicationId: string) {
  return getInterviewApplication(http, applicationId).pipe(
    switchMap((application) => {
      if (application?.applicationId.toLowerCase() !== applicationId) {
        throw new HttpErrorResponse({ status: 404 });
      }
      if (application.stage !== 'OfferAccepted' || !application.rowVersion) {
        return of<VerificationContext>({
          application, offer: null,
          blocker: application.stage !== 'OfferAccepted'
            ? 'Work-email verification requires an application in OfferAccepted.'
            : 'The current application version is unavailable.',
        });
      }
      return offers.list({ applicationId, pageSize: 2 }).pipe(
        switchMap(({ items, totalCount }) => {
          if (totalCount !== 1 || items.length !== 1 || items[0].applicationId !== application.applicationId) {
            return of<VerificationContext>({
              application, offer: null, blocker: 'The application’s current offer could not be verified.',
            });
          }
          return offers.getDetails(items[0].offerId).pipe(
            map((offer): VerificationContext => ({
              application, offer,
              blocker: offer?.offerId === items[0].offerId && offer?.applicationId === application.applicationId &&
                offer.status === 'Accepted' && offer.version === offer.currentVersion &&
                !!verificationGuid(offer.offerVersionId) && !!offer.rowVersion &&
                offer.hrDetails?.applicationRowVersion === application.rowVersion &&
                offer.response?.decision === 'Accept' && offer.response.acknowledgedTerms &&
                offer.response.version === offer.version &&
                Date.parse(offer.response.respondedAtUtc) < Date.parse(offer.responseDeadlineUtc)
                ? '' : 'The exact accepted offer or its current version could not be verified.',
            })),
          );
        }),
      );
    }),
  );
}

export function verificationError(error: unknown, publicPage = false): { message: string; conflict: boolean; terminal: boolean } {
  const status = error instanceof HttpErrorResponse ? error.status : 500;
  const messages: Readonly<Record<number, string>> = {
    0: 'Unable to connect. Check your connection and try again.',
    400: publicPage ? 'This verification link is invalid, expired, already used, or unavailable.'
      : 'The verification request is invalid. Check the work email and try again.',
    401: 'Your session has ended. Sign in to continue.',
    403: 'You do not have access to this verification.',
    404: publicPage ? 'This verification link is invalid, expired, already used, or unavailable.'
      : 'The application or offer could not be found.',
    409: publicPage ? 'Verification state changed. Try again or contact HR if the link no longer works.'
      : 'The application or offer may have changed. Reload current data before requesting verification again.',
    429: 'Too many verification attempts. Wait a minute before trying again.',
    503: 'The verification service is temporarily unavailable. Please try again later.',
  };
  return {
    message: messages[status] ?? 'Verification could not be completed. Please try again.',
    conflict: status === 409,
    terminal: publicPage && (status === 400 || status === 404),
  };
}
