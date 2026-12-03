import { HttpClient } from '@angular/common/http';
import { EMPTY, expand, forkJoin, map, of, reduce, switchMap } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api.config';
import { getInterviewApplication, InterviewApplication } from '../interviews/interview-application';
import { InterviewApiService } from '../interviews/interview-api.service';
import { InterviewScheduleItem } from '../interviews/interview.models';
import { OfferApiService } from './offer-api.service';
import { OfferDetailsResponse } from './offer.models';
import { offerGuid } from './offer-view';

interface OfferApplication extends InterviewApplication {
  vacancyId: string;
  vacancyRevisionId: string;
  appliedAtUtc: string;
}

interface VacancyRevision {
  vacancyRevisionId: string;
  revision: number;
  title: string;
  employmentType: string;
  openings: number;
  submittedAtUtc: string | null;
  criteria: readonly { kind: string }[];
  decision: { decision: string; approverRole: string; atUtc: string } | null;
}

interface Timeline {
  applicationId: string;
  currentStage: string;
  events: readonly {
    fromStage: string | null; toStage: string; atUtc: string; actorRole: string | null; reason: string | null;
  }[];
}

export interface OfferIssueContext {
  application: OfferApplication;
  existing: OfferDetailsResponse | null;
  revision: VacancyRevision | null;
  completedRounds: number;
  blocker: string;
}

export function canReissueStatus(status: string): boolean {
  return status === 'Expired' || status === 'Withdrawn' || status === 'Declined';
}

function isOfferApplication(value: InterviewApplication | null): value is OfferApplication {
  return !!value && 'vacancyId' in value && typeof value.vacancyId === 'string' && !!offerGuid(value.vacancyId) &&
    'vacancyRevisionId' in value && typeof value.vacancyRevisionId === 'string' && !!offerGuid(value.vacancyRevisionId) &&
    'appliedAtUtc' in value && typeof value.appliedAtUtc === 'string' && Number.isFinite(Date.parse(value.appliedAtUtc));
}

export function loadOfferIssueContext(
  http: HttpClient, offers: OfferApiService, interviews: InterviewApiService, applicationId: string,
) {
  const applicationUrl = `${API_BASE_URL}/applications/${encodeURIComponent(applicationId)}`;
  return getInterviewApplication(http, applicationId).pipe(
    switchMap((application) => {
      if (!isOfferApplication(application) || application.applicationId.toLowerCase() !== applicationId.toLowerCase()) {
        throw new Error('Application context is incomplete');
      }

      const vacancyUrl = `${API_BASE_URL}/vacancies/${encodeURIComponent(application.vacancyId)}`;
      const existing = offers.list({ applicationId, pageSize: 2 }).pipe(
        switchMap(({ items, totalCount }) => {
          if (totalCount === 0 && items.length === 0) return of(null);
          if (totalCount !== 1 || items.length !== 1 || items[0].applicationId !== application.applicationId) {
            throw new Error('Offer context is inconsistent');
          }
          return offers.getDetails(items[0].offerId);
        }),
      );
      const rounds = (page: number) => interviews.list({ applicationId, page, pageSize: 100 }).pipe(
        map((result) => {
          if (!result.success || !result.data) throw new Error('Interview context unavailable');
          return result.data;
        }),
      );

      return forkJoin({
        existing,
        rounds: rounds(1).pipe(
          expand((page) => page.page * page.pageSize < page.totalCount ? rounds(page.page + 1) : EMPTY),
          reduce((all, page) => all.concat(page.items), [] as InterviewScheduleItem[]),
        ),
        vacancy: http.get<{ vacancyId: string; publishedAtUtc: string | null }>(vacancyUrl),
        revisions: http.get<{ vacancyId: string; revisions: readonly VacancyRevision[] }>(vacancyUrl + '/revisions'),
        timeline: http.get<Timeline>(applicationUrl + '/timeline'),
      }).pipe(map(({ existing, rounds, vacancy, revisions, timeline }): OfferIssueContext => {
        const revision = revisions.revisions.find((entry) => entry.vacancyRevisionId === application.vacancyRevisionId) ?? null;
        const requiredRounds = rounds.filter((round) => round.status !== 'Cancelled');
        const completedRounds = requiredRounds.filter((round) => round.status === 'Completed').length;
        const latest = timeline.events.at(-1);
        const validStage = timeline.applicationId === application.applicationId &&
          timeline.currentStage === application.stage && latest?.toStage === application.stage &&
          Date.parse(latest.atUtc) <= Date.now() && Date.parse(application.appliedAtUtc) <= Date.now();
        const approval = revision?.decision;
        const criteria = revision?.criteria.filter((criterion) => criterion.kind === 'InterviewCriterion').length ?? 0;
        let blocker = '';
        if (!application.rowVersion) {
          blocker = 'The current application version is unavailable.';
        } else if (existing && (existing.applicationId !== application.applicationId ||
          existing.vacancyRevisionId !== application.vacancyRevisionId || existing.version !== existing.currentVersion ||
          !existing.hrDetails?.offerRowVersion || existing.hrDetails.applicationRowVersion !== application.rowVersion)) {
          blocker = 'Application and offer versions could not be verified together. Reload the current data.';
        } else if (existing ? application.stage !== 'UnderReview' : application.stage !== 'Interview') {
          blocker = existing ? 'Recruitment must return the application to UnderReview before reissuance.'
            : 'Initial issuance requires the application to be in Interview.';
        } else if (existing && (!canReissueStatus(existing.status) || existing.currentVersion >= 2147483647)) {
          blocker = 'The current offer version cannot be reissued.';
        } else if (!validStage || (existing && (!existing.statusChangedAtUtc || latest?.actorRole !== 'HRManager' ||
          !latest.reason?.trim() || (latest.fromStage !== 'OfferSent' && latest.fromStage !== 'OfferDeclined') ||
          !(Date.parse(latest.atUtc) >= Date.parse(existing.statusChangedAtUtc))))) {
          blocker = 'The required application stage history could not be verified.';
        } else if (vacancy.vacancyId !== application.vacancyId || revisions.vacancyId !== application.vacancyId ||
          !vacancy.publishedAtUtc || !revision?.submittedAtUtc || !revision.title.trim() || revision.title.length > 200 ||
          revision.openings < 1 || !['FullTime', 'PartTime', 'Contract', 'Internship', 'Temporary'].includes(revision.employmentType) ||
          approval?.decision !== 'Approved' || approval.approverRole !== 'CEO' ||
          !(Date.parse(approval.atUtc) >= Date.parse(revision.submittedAtUtc) &&
            Date.parse(approval.atUtc) <= Date.parse(application.appliedAtUtc)) || criteria < 1 || criteria > 100) {
          blocker = 'The approved vacancy revision and interview criteria could not be verified.';
        } else if (!completedRounds || completedRounds !== requiredRounds.length ||
          rounds.some((round) => round.applicationId !== application.applicationId || round.vacancyId !== application.vacancyId)) {
          blocker = 'At least one non-cancelled interview must be completed, and all non-cancelled rounds must be complete.';
        }
        return { application, existing, revision, completedRounds, blocker };
      }));
    }),
  );
}
