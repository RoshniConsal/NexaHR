import { HttpClient } from '@angular/common/http';
import { EMPTY, expand, forkJoin, map, of, reduce, switchMap } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api.config';
import { OfferApiService } from '../offers/offer-api.service';
import { readVerificationContext, verificationGuid, VerificationContext } from './verification-context';

export interface ActivationEmployment {
  departmentId: string;
  departmentName: string;
  designation: string;
  joiningDate: string;
  vacancyRevisionId: string;
}

interface DepartmentPage {
  items: readonly { departmentId: string; name: string; isArchived: boolean }[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface ActivationRead {
  context: VerificationContext;
  employment: ActivationEmployment | null;
  blocker: string;
}

export function readActivationEmployment(http: HttpClient, offers: OfferApiService, applicationId: string) {
  return readVerificationContext(http, offers, applicationId).pipe(
    switchMap((context) => {
      const offer = context.offer;
      if (context.blocker || !offer) {
        return of<ActivationRead>({ context, employment: null, blocker: context.blocker });
      }
      const application = context.application;
      const vacancyId = 'vacancyId' in application && typeof application.vacancyId === 'string'
        ? verificationGuid(application.vacancyId) : undefined;
      const revisionId = 'vacancyRevisionId' in application && typeof application.vacancyRevisionId === 'string'
        ? verificationGuid(application.vacancyRevisionId) : undefined;
      if (!vacancyId || !revisionId || vacancyId !== offer.vacancyId || revisionId !== offer.vacancyRevisionId) {
        return of<ActivationRead>({ context, employment: null, blocker: 'The accepted vacancy revision could not be verified.' });
      }

      const url = `${API_BASE_URL}/vacancies/${vacancyId}`;
      return forkJoin({
        vacancy: http.get<{ vacancyId: string; publishedRevisionId: string | null; status: string }>(url),
        history: http.get<{
          vacancyId: string;
          revisions: readonly {
            vacancyRevisionId: string; departmentId: string; submittedAtUtc: string | null; openings: number;
            decision: { decision: string; approverRole: string } | null;
          }[];
        }>(url + '/revisions'),
      }).pipe(switchMap(({ vacancy, history }) => {
        const revision = history.revisions.find((item) => item.vacancyRevisionId === revisionId);
        const departmentId = verificationGuid(revision?.departmentId ?? null);
        if (vacancy.vacancyId !== vacancyId || history.vacancyId !== vacancyId || vacancy.publishedRevisionId !== revisionId ||
          !['Published', 'Paused', 'Closed'].includes(vacancy.status) || !revision?.submittedAtUtc ||
          revision.openings < 1 || revision.decision?.decision !== 'Approved' ||
          revision.decision.approverRole !== 'CEO' || !departmentId ||
          !offer.position.trim() || offer.position.length > 200 || /[\p{Cc}]/u.test(offer.position) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(offer.proposedJoiningDate)) {
          return of<ActivationRead>({ context, employment: null, blocker: 'The approved employment terms could not be verified.' });
        }
        const departments = (page: number) => http.get<DepartmentPage>(`${API_BASE_URL}/departments`, {
          params: { page, pageSize: 100, includeArchived: false },
        });

        return departments(1).pipe(
          expand((page) => page.items.some((item) => item.departmentId === departmentId && !item.isArchived) ||
            page.page * page.pageSize >= page.totalCount ? EMPTY : departments(page.page + 1)),
          reduce((found, page) => found ?? page.items.find((item) => item.departmentId === departmentId && !item.isArchived),
            undefined as DepartmentPage['items'][number] | undefined),
          map((department): ActivationRead => ({
            context,
            employment: department ? {
              departmentId, departmentName: department.name, vacancyRevisionId: revisionId,
              designation: offer.position, joiningDate: offer.proposedJoiningDate,
            } : null,
            blocker: department ? '' : 'The approved department is unavailable.',
          })),
        );
      }));
    }),
  );
}
