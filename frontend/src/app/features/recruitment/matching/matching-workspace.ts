import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import type { ApplicationDetails } from '../applications/application.models';
import { ApplicationService } from '../applications/application.service';
import { applicationStageLabel } from '../applications/application-stages';
import { hasId, isTimestamp, sameId } from '../cv-review/cv-review-lifecycle';
import type { CvReviewWorkspaceResponse } from '../cv-review/cv-review.models';
import { CvReviewService } from '../cv-review/cv-review.service';
import type { CvMatchResponse, MatchResult, SkillCatalogueResponse } from './matching.models';
import { MatchingService, SkillCatalogueService } from './matching.service';
import { INVALID_RESPONSE, reasonLabel, requestError } from './matching.validation';
import { RecruitmentSession } from './recruitment-session';

const experienceLabels = {
  NotRequired: 'No minimum required',
  MinimumEvidenced: 'Minimum evidenced',
  InsufficientEvidence: 'Insufficient evidence',
  MinimumNotEvidenced: 'Minimum not evidenced',
};

@Component({
  selector: 'app-matching-workspace',
  imports: [DatePipe, RouterLink],
  templateUrl: './matching-workspace.html',
  styleUrl: './matching.scss',
})
export class MatchingWorkspace extends RecruitmentSession implements OnInit, OnDestroy {
  private readonly applications = inject(ApplicationService);
  private readonly reviews = inject(CvReviewService);
  private readonly matching = inject(MatchingService);
  private readonly catalogues = inject(SkillCatalogueService);
  private readonly route = inject(ActivatedRoute);
  private routeSubscription?: Subscription;
  private resultRequest?: Subscription;

  readonly applicationId = signal('');
  readonly application = signal<ApplicationDetails | null>(null);
  readonly review = signal<CvReviewWorkspaceResponse | null>(null);
  readonly catalogue = signal<SkillCatalogueResponse | null>(null);
  readonly history = signal<readonly CvMatchResponse[] | null>(null);
  readonly selected = signal<MatchResult | null>(null);
  readonly selectedId = signal('');
  readonly errors = signal<Readonly<Record<string, string>>>({});
  readonly loading = signal(0);
  readonly resultLoading = signal(false);
  readonly generating = signal(false);
  readonly reconciliationRequired = signal(false);
  readonly notice = signal('');
  readonly stageLabel = applicationStageLabel;
  readonly reasonLabel = reasonLabel;
  readonly experienceLabels = experienceLabels;

  readonly prerequisites = computed(() => {
    if (this.loading()) return 'Checking matching prerequisites…';
    const application = this.application();
    const workspace = this.review();
    const latest = workspace?.latestReview;
    if (!application || !workspace || !this.catalogue() || !this.history())
      return 'Refresh to verify the application, CV review, catalogue and matching history.';
    if (
      !sameId(workspace.vacancyId, application.vacancyId) ||
      !sameId(workspace.document.documentId, application.documentId) ||
      !sameId(workspace.applicationVacancyRevisionId, application.vacancyRevisionId)
    )
      return 'The application and CV review sources could not be reconciled. Refresh the workspace.';
    if (workspace.document.scanStatus !== 'Clean') return 'A clean submitted CV is required.';
    if (latest?.status !== 'Confirmed' || !isTimestamp(latest.confirmedAtUtc))
      return reasonLabel('confirmed_review_required');
    if (this.catalogue()?.version === 0) return reasonLabel('skill_catalogue_required');
    return '';
  });

  readonly canGenerate = computed(
    () =>
      this.hasSession() &&
      !this.prerequisites() &&
      !this.generating() &&
      !this.reconciliationRequired(),
  );
  readonly staleReasons = computed(() => {
    const selected = this.selected();
    if (!selected) return [];
    const review = this.review()?.latestReview;
    const catalogue = this.catalogue();
    const application = this.application();
    const summary = this.history()?.find((item) => sameId(item.id, selected.id));
    const reasons = new Set([...(summary?.staleReasons ?? []), ...selected.staleReasons]);
    if (application && !sameId(selected.documentId, application.documentId))
      reasons.add('document_changed');
    if (review && !sameId(selected.cvReviewVersionId, review.reviewVersionId))
      reasons.add('review_version_changed');
    if (review && !sameId(selected.vacancyRevisionId, review.vacancyRevisionId))
      reasons.add('vacancy_revision_changed');
    if (catalogue && !sameId(selected.skillCatalogueVersionId, catalogue.id))
      reasons.add('skill_catalogue_version_changed');
    return [...reasons];
  });

  ngOnInit(): void {
    this.routeSubscription = this.route.paramMap.subscribe((params) => {
      this.applicationId.set(params.get('applicationId') ?? '');
      this.reconciliationRequired.set(false);
      this.load();
    });
  }

  ngOnDestroy(): void {
    this.routeSubscription?.unsubscribe();
    this.cancelRequests();
    this.clearPrivateState();
  }

  canLeave(): boolean {
    return !this.hasSession() || !this.generating();
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (!this.canLeave()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  refresh(): void {
    if (!this.generating()) this.load();
  }

  private load(): void {
    const needsReconciliation = this.reconciliationRequired();
    this.cancelRequests();
    this.clearPrivateState();
    this.reconciliationRequired.set(needsReconciliation);
    if (!this.hasSession()) return;
    const id = this.applicationId();
    if (!hasId(id)) {
      this.setError('Application', 'The application link is invalid.');
      return;
    }

    this.loading.set(4);
    this.watch(
      this.applications.getDetails(id),
      (value) => {
        if (
          !sameId(value?.applicationId, id) ||
          !hasId(value.documentId) ||
          !hasId(value.vacancyId) ||
          !hasId(value.vacancyRevisionId) ||
          typeof value.jobTitle !== 'string' ||
          typeof value.stage !== 'string' ||
          (value.candidateName !== null && typeof value.candidateName !== 'string')
        ) {
          this.loadFailed('Application', INVALID_RESPONSE);
          return;
        }
        this.application.set(value);
        this.finishLoad();
      },
      (error) => this.loadFailed('Application', error),
    );

    this.watch(
      this.reviews.getWorkspace(id),
      (value) => {
        const review = value?.latestReview;
        if (
          !sameId(value?.applicationId, id) ||
          !hasId(value.document?.documentId) ||
          !hasId(value.vacancyId) ||
          !hasId(value.applicationVacancyRevisionId) ||
          !hasId(value.reviewVacancyRevisionId) ||
          (review &&
            (!hasId(review.reviewVersionId) ||
              !sameId(review.documentId, value.document.documentId) ||
              !sameId(review.vacancyRevisionId, value.reviewVacancyRevisionId) ||
              !Number.isSafeInteger(review.version) ||
              review.version < 1 ||
              (review.status !== 'Draft' && review.status !== 'Confirmed') ||
              (review.status === 'Confirmed' && !isTimestamp(review.confirmedAtUtc))))
        ) {
          this.loadFailed('CV review', INVALID_RESPONSE);
          return;
        }
        this.review.set(value);
        this.finishLoad();
      },
      (error) => this.loadFailed('CV review', error),
    );

    this.watch(
      this.catalogues.current(),
      (value) => {
        this.catalogue.set(value);
        this.finishLoad();
      },
      (error) => this.loadFailed('Skill catalogue', error),
    );

    this.watch(
      this.matching.history(id),
      (value) => {
        this.history.set(value);
        if (this.reconciliationRequired()) {
          this.notice.set(
            'Matching history refreshed. Review any new runs before generating again.',
          );
        }
        this.reconciliationRequired.set(false);
        if (value[0]) this.inspect(value[0].id);
        this.finishLoad();
      },
      (error) => this.loadFailed('Matching history', error),
    );
  }

  private loadFailed(source: string, error: unknown): void {
    this.setError(
      source,
      requestError(error, 'The data could not be loaded. Refresh to try again.'),
    );
    this.finishLoad();
  }

  private finishLoad(): void {
    this.loading.update((remaining) => remaining - 1);
  }

  inspect(id: string): void {
    const summary = this.history()?.find((item) => sameId(item.id, id));
    if (!summary || !this.hasSession() || this.generating()) return;
    this.resultRequest?.unsubscribe();
    this.selected.set(null);
    this.selectedId.set(summary.id);
    this.resultLoading.set(true);
    this.setError('Match result', '');
    this.resultRequest = this.watch(
      this.matching.result(summary.id, this.applicationId()),
      (value) => {
        this.resultLoading.set(false);
        if (
          !sameId(value.documentId, summary.documentId) ||
          !sameId(value.cvReviewVersionId, summary.cvReviewVersionId) ||
          !sameId(value.vacancyRevisionId, summary.vacancyRevisionId) ||
          !sameId(value.skillCatalogueVersionId, summary.skillCatalogueVersionId) ||
          value.version !== summary.version ||
          value.inputSha256Hash !== summary.inputSha256Hash ||
          value.sourceSha256Hash !== summary.sourceSha256Hash ||
          value.createdAtUtc !== summary.createdAtUtc ||
          value.ruleVersion !== summary.ruleVersion ||
          value.score !== summary.score ||
          value.matchedWeight !== summary.matchedWeight ||
          value.totalWeight !== summary.totalWeight
        ) {
          this.setError('Match result', requestError(INVALID_RESPONSE, ''));
          return;
        }
        this.selected.set(value);
      },
      (error) => {
        this.resultLoading.set(false);
        this.setError(
          'Match result',
          requestError(error, 'The matching result could not be loaded.'),
        );
      },
    );
  }

  generate(): void {
    if (!this.canGenerate()) return;
    const history = this.history()!;
    const review = this.review()!.latestReview!;
    const catalogue = this.catalogue()!;
    this.generating.set(true);
    this.notice.set('');
    this.setError('Generation', '');
    this.watch(
      this.matching.generate(this.applicationId()),
      (value) => {
        this.generating.set(false);
        if (
          (history[0] && value.version <= history[0].version) ||
          history.some((item) => sameId(item.id, value.id)) ||
          !sameId(value.documentId, review.documentId) ||
          !sameId(value.cvReviewVersionId, review.reviewVersionId) ||
          !sameId(value.vacancyRevisionId, review.vacancyRevisionId) ||
          !sameId(value.skillCatalogueVersionId, catalogue.id)
        ) {
          this.generationFailed(INVALID_RESPONSE);
          return;
        }
        this.resultRequest?.unsubscribe();
        this.resultLoading.set(false);
        this.setError('Match result', '');
        this.history.set([
          { ...value, criteria: null, evidence: null, experienceAssessment: null },
          ...history,
        ]);
        this.selectedId.set(value.id);
        this.selected.set(value);
        this.notice.set(`Matching run ${value.version} created.`);
      },
      (error) => this.generationFailed(error),
    );
  }

  private generationFailed(error: unknown): void {
    this.generating.set(false);
    this.reconciliationRequired.set(true);
    this.setError(
      'Generation',
      `${requestError(error, 'The generation outcome could not be verified.')} Refresh and review the matching history before generating again.`,
    );
  }

  private setError(source: string, message: string): void {
    this.errors.update((items) => ({ ...items, [source]: message }));
  }

  protected clearPrivateState(): void {
    this.application.set(null);
    this.review.set(null);
    this.catalogue.set(null);
    this.history.set(null);
    this.selected.set(null);
    this.selectedId.set('');
    this.loading.set(0);
    this.resultLoading.set(false);
    this.generating.set(false);
    this.reconciliationRequired.set(false);
    this.errors.set({});
    this.notice.set('');
  }
}
