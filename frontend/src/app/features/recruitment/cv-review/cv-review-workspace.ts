import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  computed,
  effect,
  HostListener,
  inject,
  OnDestroy,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  exhaustMap,
  map,
  Observable,
  Subscription,
  takeUntil,
  takeWhile,
  timeout,
  timer,
} from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { applicationStageLabel } from '../applications/application-stages';
import { validApplicationRowVersion } from '../applications/hr-stage-transition.rules';
import type { VacancyRevision } from '../vacancies/vacancy.models';
import { VacancyService } from '../vacancies/vacancy.service';
import { CvReviewDraftEditor } from './cv-review-draft-editor';
import {
  EMPTY_DRAFT,
  EMPTY_EDUCATION,
  EMPTY_EXPERIENCE,
  isCvDuplicateResolution,
  safeDraftErrors,
  validateCvDraft,
  type CvDraftErrors,
  type CvDraftFields,
} from './cv-review-draft.validation';
import {
  isCvFieldEvidenceList,
  isCvStructuredValues,
  type CvExtractionResponse,
  type CvExtractionStatus,
} from './cv-extraction.models';
import { CvExtractionService } from './cv-extraction.service';
import type {
  CvFieldEvidence,
  CvReviewConfirmationResponse,
  CvReviewHistoryResponse,
  CvReviewRevalidationResponse,
  CvReviewDraftRequest,
  CvReviewDraftResponse,
  CvReviewVersionResponse,
  CvReviewWorkspaceResponse,
  CvStructuredValues,
} from './cv-review.models';
import { CvReviewService } from './cv-review.service';
import {
  approvedTargets,
  confirmationIssue,
  hasId,
  isEarlierTimestamp,
  isTimestamp,
  matchesDuplicateFlags,
  MAX_REVIEW_PAGE,
  MAX_REVIEW_VERSION,
  REVIEW_PAGE_SIZE,
  sameId,
  sameNullableId,
  validHistoryPage,
  validReviewRecord,
} from './cv-review-lifecycle';
import { CvReviewWorkflowPanel } from './cv-review-workflow-panel';

type ReviewAction = 'confirm' | 'revalidate';
type ReviewActionResponse = CvReviewConfirmationResponse | CvReviewRevalidationResponse;

const POLL_INTERVAL_MS = 3_000;
const POLL_WINDOW_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;
const WORKSPACE_MISMATCH = 'The review data could not be matched to this application.';
const RUN_MISMATCH = 'The extraction data could not be matched to the submitted CV.';
const DRAFT_RECONCILIATION =
  'The saved review or its criteria changed. Compare the latest HR-reviewed values before discarding your unsaved edits.';

const EXTRACTION_LABELS: Record<CvExtractionStatus, string> = {
  Queued: 'Queued',
  Processing: 'Processing',
  ReadyForReview: 'Ready for review',
  Failed: 'Failed',
};

function isActive(status: CvExtractionStatus | undefined): boolean {
  return status === 'Queued' || status === 'Processing';
}

function draftFingerprint(draft: CvDraftFields): string {
  return JSON.stringify(draft, (_key, value: unknown) => {
    if (typeof value === 'number' && !Number.isFinite(value)) return 'invalid number';
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  });
}

function draftFromReview(review: CvReviewVersionResponse | null): CvDraftFields {
  return review
    ? { values: review.reviewedValues, duplicateResolution: review.duplicateResolution }
    : EMPTY_DRAFT;
}

@Component({
  selector: 'app-cv-review-workspace',
  standalone: true,
  imports: [DatePipe, NgTemplateOutlet, RouterLink, CvReviewDraftEditor, CvReviewWorkflowPanel],
  templateUrl: './cv-review-workspace.html',
  styleUrl: './cv-review-workspace.scss',
})
export class CvReviewWorkspace implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly reviewService = inject(CvReviewService);
  private readonly extractionService = inject(CvExtractionService);
  private readonly vacancyService = inject(VacancyService);
  private readonly route = inject(ActivatedRoute);
  // Token refresh preserves the profile object. Signing in establishes a new profile.
  private readonly initialProfile = this.auth.profile();
  private readonly routeSubscription = new Subscription();
  private scope = new Subscription();
  private resultRequest?: Subscription;
  private reviewHistoryRequest?: Subscription;
  private reviewHistoryOpened = false;
  private draftSource: CvReviewWorkspaceResponse | null = null;
  private savedReview: CvReviewVersionResponse | null = null;
  private readonly draftBaseline = signal(EMPTY_DRAFT);
  private readonly serverDraftErrors = signal<CvDraftErrors>({});
  private readonly showDraftValidation = signal(false);

  readonly reviewAction = signal<ReviewAction | null>(null);
  readonly reviewActionError = signal('');
  readonly reviewActionNotice = signal('');
  readonly reviewHistory = signal<CvReviewHistoryResponse | null>(null);
  readonly reviewHistoryLoading = signal(false);
  readonly reviewHistoryError = signal('');
  readonly reviewHistoryPage = signal(1);
  readonly inspectedReview = signal<CvReviewVersionResponse | null>(null);
  readonly approvedRevisions = signal<readonly VacancyRevision[] | null>(null);
  readonly revisionsLoading = signal(false);
  readonly revisionsError = signal('');
  private readonly targetRevisionId = signal('');
  readonly selectedRevision = computed(
    () =>
      this.approvedRevisions()?.find((revision) =>
        sameId(revision.vacancyRevisionId, this.targetRevisionId()),
      ) ?? null,
  );
  readonly mutationPending = computed(() => this.savingDraft() || this.reviewAction() !== null);

  readonly draft = signal<CvDraftFields | null>(null);
  readonly savingDraft = signal(false);
  readonly updatingDraftSource = signal(false);
  readonly draftRefreshRequired = signal(false);
  readonly reconcileDraft = signal(false);
  readonly draftError = signal('');
  readonly draftNotice = signal('');

  readonly draftDirty = computed(() => {
    const draft = this.draft();
    return draft !== null && draftFingerprint(draft) !== draftFingerprint(this.draftBaseline());
  });

  readonly draftErrors = computed(() => {
    const draft = this.draft();
    return this.showDraftValidation() && draft
      ? { ...validateCvDraft(draft, this.draftBaseline()), ...this.serverDraftErrors() }
      : this.serverDraftErrors();
  });

  readonly applicationId = signal('');
  readonly workspace = signal<CvReviewWorkspaceResponse | null>(null);
  readonly runs = signal<readonly CvExtractionResponse[]>([]);
  readonly selectedRun = signal<CvExtractionResponse | null>(null);
  readonly selectedRunId = signal<string | null>(null);
  readonly loading = signal(false);
  readonly historyLoading = signal(false);
  readonly historyAvailable = signal(false);
  readonly resultLoading = signal(false);
  readonly queuing = signal(false);
  readonly polling = signal(false);
  readonly refreshRequired = signal(false);
  readonly accessError = signal('');
  readonly workspaceError = signal('');
  readonly extractionMessage = signal('');
  readonly resultError = signal('');

  readonly stageLabel = applicationStageLabel;
  readonly latest = computed(() => this.runs()[0] ?? this.workspace()?.latestExtraction ?? null);
  private readonly reviewSourceUnavailable = computed(() => {
    const workspace = this.workspace();
    if (!workspace || this.loading() || this.historyLoading() || this.updatingDraftSource())
      return 'Checking the current review sources.';
    if (this.draftRefreshRequired() || this.refreshRequired())
      return 'Refresh the workspace before saving.';
    if (this.reconcileDraft()) return DRAFT_RECONCILIATION;
    if (workspace.stage !== 'Applied' && workspace.stage !== 'UnderReview') {
      return 'Drafts can be saved during Applied or Under review.';
    }
    if (workspace.document.scanStatus !== 'Clean') return 'A clean submitted CV is required.';
    if (
      this.queuing() ||
      this.polling() ||
      isActive(this.latest()?.status) ||
      isActive(workspace.latestExtraction?.status)
    ) {
      return 'Wait for the current extraction to finish before saving.';
    }
    if (!this.hasCurrentExtraction(workspace))
      return 'Refresh the workspace to load the current extraction version.';
    return '';
  });

  readonly draftUnavailable = computed(() => {
    const sourceIssue = this.reviewSourceUnavailable();
    if (sourceIssue) return sourceIssue;
    const workspace = this.workspace()!;
    if (
      workspace.latestReview?.status === 'Confirmed' &&
      !this.draftDirty() &&
      sameNullableId(
        workspace.latestReview.extractionRunId,
        workspace.latestExtraction?.extractionRunId ?? null,
      )
    ) {
      return 'Change the reviewed values or duplicate resolution to start a new draft.';
    }
    return '';
  });

  readonly canSaveDraft = computed(
    () =>
      this.hasSession() && !!this.draft() && !this.mutationPending() && !this.draftUnavailable(),
  );

  private readonly persistedReviewUnavailable = computed(() => {
    if (this.savingDraft()) return 'Wait for the draft save to finish.';
    const workspace = this.workspace();
    const review = workspace?.latestReview;
    const sourceIssue = this.reviewSourceUnavailable();
    if (sourceIssue) return sourceIssue;
    if (this.draftDirty()) return 'Save your changes before taking action on the review.';
    if (!workspace || !review) return '';
    if (review.version >= MAX_REVIEW_VERSION) return 'This review has reached its version limit.';
    const extraction = workspace.latestExtraction;
    if (!sameNullableId(review.extractionRunId, extraction?.extractionRunId ?? null)) {
      return 'Save a new draft that uses the current extraction.';
    }
    if (
      extraction &&
      (!isTimestamp(extraction.completedAtUtc) ||
        !isTimestamp(review.createdAtUtc) ||
        isEarlierTimestamp(review.createdAtUtc, extraction.completedAtUtc))
    ) {
      return 'The saved review must follow the completion of the current extraction.';
    }
    return '';
  });

  readonly revalidationUnavailable = computed(
    () =>
      this.persistedReviewUnavailable() ||
      (this.workspace()?.latestReview ? '' : 'Save a CV review draft before revalidation.'),
  );

  readonly confirmationUnavailable = computed(() => {
    const workspace = this.workspace();
    return this.persistedReviewUnavailable() || (workspace ? confirmationIssue(workspace) : '');
  });

  readonly canQueue = computed(
    () =>
      this.hasSession() &&
      this.workspace()?.document.scanStatus === 'Clean' &&
      this.historyAvailable() &&
      !this.queuing() &&
      !this.mutationPending() &&
      !this.draftRefreshRequired() &&
      !this.loading() &&
      !this.updatingDraftSource() &&
      !this.polling() &&
      !this.refreshRequired() &&
      !isActive(this.latest()?.status),
  );

  readonly extractedValues = computed<CvStructuredValues | null>(() => {
    const run = this.selectedRun();
    return run?.status === 'ReadyForReview' && isCvStructuredValues(run.result) ? run.result : null;
  });

  private readonly copyableExtraction = computed(() => {
    const values = this.extractedValues();
    if (
      !values ||
      Object.keys(values).length !== Object.keys(EMPTY_DRAFT.values).length ||
      values.education.some(
        (entry) => Object.keys(entry).length !== Object.keys(EMPTY_EDUCATION).length,
      ) ||
      values.experience.some(
        (entry) => Object.keys(entry).length !== Object.keys(EMPTY_EXPERIENCE).length,
      ) ||
      Object.keys(validateCvDraft({ ...EMPTY_DRAFT, values })).length
    )
      return null;
    return values;
  });

  readonly canCopyProfile = computed(() => {
    const profile = this.workspace()?.profileDefaults;
    const values = this.draft()?.values;
    return (
      !!profile &&
      !!values &&
      (['fullName', 'email', 'phoneNumber'] as const).some(
        (field) => values[field] === null && profile[field] !== null,
      )
    );
  });

  readonly canCopyExtraction = computed(() => {
    const source = this.copyableExtraction();
    const values = this.draft()?.values;
    return (
      !!source &&
      !!values &&
      ((['fullName', 'email', 'phoneNumber'] as const).some(
        (field) => values[field] === null && source[field] !== null,
      ) ||
        (['skills', 'education', 'experience'] as const).some(
          (field) => !values[field].length && !!source[field].length,
        ))
    );
  });

  readonly evidence = computed<readonly CvFieldEvidence[] | null>(() => {
    const evidence = this.selectedRun()?.evidence;
    return this.extractedValues() && isCvFieldEvidenceList(evidence) ? evidence : null;
  });

  constructor() {
    effect(() => {
      if (!this.hasSession()) this.clearPrivateData();
    });
  }

  hasSession(): boolean {
    const profile = this.auth.profile();
    return (
      this.auth.isAuthenticated() &&
      profile !== null &&
      profile === this.initialProfile &&
      profile.role === 'HRManager' &&
      profile.isActive &&
      profile.emailConfirmed &&
      !this.accessError()
    );
  }

  ngOnInit(): void {
    this.routeSubscription.add(
      this.route.paramMap.subscribe((params) => {
        this.applicationId.set(params.get('applicationId') ?? '');
        if (this.hasSession()) this.loadApplication();
      }),
    );
  }

  ngOnDestroy(): void {
    this.routeSubscription.unsubscribe();
    this.clearPrivateData();
  }

  refresh(): void {
    if (!this.hasSession() || this.queuing() || this.mutationPending()) return;
    this.loadApplication(true);
  }

  private loadApplication(keepDraft = false): void {
    if (keepDraft) this.clearWorkspace();
    else this.clearPrivateData();
    const id = this.applicationId();
    if (!hasId(id)) {
      this.workspaceError.set('This application link is invalid.');
      return;
    }

    this.loading.set(true);
    const scope = this.scope;
    scope.add(
      this.reviewService
        .getWorkspace(id)
        .pipe(timeout(REQUEST_TIMEOUT_MS))
        .subscribe({
          next: (workspace) => {
            if (!this.isCurrent(scope)) return;
            this.loading.set(false);
            if (!this.acceptWorkspace(workspace, id)) {
              this.workspaceError.set(WORKSPACE_MISMATCH);
              return;
            }
            this.loadHistory(workspace, scope);
            if (this.reviewHistoryOpened && this.isCurrent(scope)) this.loadReviewHistory(1);
          },
          error: (error: unknown) => {
            if (this.handleAccessError(error, scope)) return;
            this.loading.set(false);
            this.workspaceError.set(
              this.errorMessage(error, 'The CV review workspace could not be loaded.'),
            );
          },
        }),
    );
  }

  private acceptWorkspace(workspace: CvReviewWorkspaceResponse, id: string): boolean {
    if (
      !sameId(workspace?.applicationId, id) ||
      !hasId(workspace.document?.documentId) ||
      !Number.isInteger(workspace.document.version) ||
      workspace.document.version < 1 ||
      !hasId(workspace.vacancyId) ||
      !hasId(workspace.applicationVacancyRevisionId) ||
      !hasId(workspace.reviewVacancyRevisionId) ||
      !validApplicationRowVersion(workspace.applicationRowVersion)
    )
      return false;

    const review = workspace.latestReview;
    const extraction = workspace.latestExtraction;
    if (
      review &&
      (!hasId(review.reviewVersionId) ||
        !sameId(review.documentId, workspace.document.documentId) ||
        !sameId(review.vacancyRevisionId, workspace.reviewVacancyRevisionId) ||
        !validApplicationRowVersion(review.rowVersion) ||
        (review.extractionRunId !== null && !hasId(review.extractionRunId)) ||
        !Number.isSafeInteger(review.version) ||
        review.version < 1 ||
        (review.status !== 'Draft' && review.status !== 'Confirmed') ||
        !isCvStructuredValues(review.reviewedValues) ||
        !isCvDuplicateResolution(review.duplicateResolution))
    )
      return false;
    if (
      extraction &&
      (!hasId(extraction.extractionRunId) ||
        !sameId(extraction.documentId, workspace.document.documentId) ||
        !validApplicationRowVersion(extraction.rowVersion) ||
        !Object.hasOwn(EXTRACTION_LABELS, extraction.status))
    )
      return false;

    const saved = this.savedReview;
    if (
      saved &&
      (!review ||
        review.version < saved.version ||
        (review.version === saved.version &&
          (!sameId(review.reviewVersionId, saved.reviewVersionId) ||
            review.rowVersion !== saved.rowVersion)))
    ) {
      this.draftError.set(
        'The saved draft has not appeared in the workspace yet. Refresh to verify it.',
      );
      this.draftRefreshRequired.set(true);
      return false;
    }
    this.savedReview = null;
    const previous = this.workspace();
    if (previous && !sameId(previous.reviewVacancyRevisionId, workspace.reviewVacancyRevisionId)) {
      this.approvedRevisions.set(null);
      this.targetRevisionId.set('');
    }
    this.workspace.set(workspace);
    if (this.draftRefreshRequired()) {
      this.draftError.set('');
      this.reviewActionError.set('');
    }
    this.draftRefreshRequired.set(false);

    if (!this.draftDirty()) {
      this.resetDraft(workspace);
    } else {
      const source = this.draftSource;
      const changed =
        !source ||
        !sameId(workspace.document.documentId, source.document.documentId) ||
        workspace.document.version !== source.document.version ||
        !sameId(workspace.reviewVacancyRevisionId, source.reviewVacancyRevisionId) ||
        !sameNullableId(
          review?.reviewVersionId ?? null,
          source.latestReview?.reviewVersionId ?? null,
        ) ||
        review?.rowVersion !== source.latestReview?.rowVersion;
      this.reconcileDraft.set(changed);
      if (!changed) this.draftSource = workspace;
    }
    return true;
  }

  private hasCurrentExtraction(workspace: CvReviewWorkspaceResponse): boolean {
    const latest = this.runs()[0];
    const snapshot = workspace.latestExtraction;
    return (
      !latest ||
      (!!snapshot &&
        sameId(latest.id, snapshot.extractionRunId) &&
        latest.status === snapshot.status)
    );
  }

  private resetDraft(workspace: CvReviewWorkspaceResponse): void {
    const draft = draftFromReview(workspace.latestReview);
    this.draftSource = workspace;
    this.draftBaseline.set(draft);
    this.draft.set(draft);
    this.reconcileDraft.set(false);
    this.showDraftValidation.set(false);
    this.serverDraftErrors.set({});
  }

  discardDraftEdits(): void {
    const workspace = this.workspace();
    if (!workspace || !this.hasSession() || this.mutationPending() || !this.reconcileDraft())
      return;
    this.resetDraft(workspace);
    this.draftNotice.set('The editor now shows the latest saved review.');
    this.draftError.set('');
  }

  editDraft(draft: CvDraftFields): void {
    if (!this.hasSession() || this.mutationPending() || !this.draft()) return;
    this.draft.set(draft);
    this.serverDraftErrors.set({});
    this.draftNotice.set('');
    if (!this.draftRefreshRequired()) this.draftError.set('');
  }

  copyProfileToDraft(): void {
    const profile = this.workspace()?.profileDefaults;
    const draft = this.draft();
    if (!profile || !draft || !this.canCopyProfile()) return;
    const { fullName, email, phoneNumber } = draft.values;
    this.editDraft({
      ...draft,
      values: {
        ...draft.values,
        fullName: fullName ?? profile.fullName,
        email: email ?? profile.email,
        phoneNumber: phoneNumber ?? profile.phoneNumber,
      },
    });
    if (this.hasSession() && !this.mutationPending())
      this.draftNotice.set('Filled empty contact fields where profile values were available.');
  }

  copyExtractionToDraft(): void {
    const source = this.copyableExtraction();
    const draft = this.draft();
    if (!source || !draft || !this.canCopyExtraction()) return;
    const { values } = draft;
    this.editDraft({
      ...draft,
      values: {
        ...values,
        fullName: values.fullName ?? source.fullName,
        email: values.email ?? source.email,
        phoneNumber: values.phoneNumber ?? source.phoneNumber,
        skills: values.skills.length ? values.skills : source.skills,
        education: values.education.length ? values.education : source.education,
        experience: values.experience.length ? values.experience : source.experience,
      },
    });
    if (this.hasSession() && !this.mutationPending())
      this.draftNotice.set('Filled empty fields where the selected extraction had values.');
  }

  saveDraft(): void {
    const workspace = this.workspace();
    const draft = this.draft();
    if (!workspace || !draft || !this.canSaveDraft()) return;

    this.draftNotice.set('');
    this.reviewActionNotice.set('');
    this.serverDraftErrors.set({});
    this.showDraftValidation.set(true);
    if (Object.keys(this.draftErrors()).length) {
      this.draftError.set('Correct the highlighted fields before saving.');
      return;
    }

    const request: CvReviewDraftRequest = {
      documentId: workspace.document.documentId,
      documentVersion: workspace.document.version,
      vacancyRevisionId: workspace.reviewVacancyRevisionId,
      applicationRowVersion: workspace.applicationRowVersion,
      expectedReviewVersionId: workspace.latestReview?.reviewVersionId ?? null,
      expectedReviewRowVersion: workspace.latestReview?.rowVersion ?? null,
      expectedExtractionRunId: workspace.latestExtraction?.extractionRunId ?? null,
      expectedExtractionRowVersion: workspace.latestExtraction?.rowVersion ?? null,
      values: draft.values,
      duplicateResolution: draft.duplicateResolution,
    };

    this.savingDraft.set(true);
    this.draftError.set('');
    const scope = this.scope;
    scope.add(
      this.reviewService
        .saveDraft(workspace.applicationId, request)
        .pipe(timeout(REQUEST_TIMEOUT_MS))
        .subscribe({
          next: (response) => {
            if (!this.isCurrent(scope)) return;
            this.savingDraft.set(false);
            if (!this.matchesDraftResponse(response, workspace, request)) {
              this.requireDraftRefresh('The server response could not be verified.');
              return;
            }

            this.savedReview = response.review;
            this.draftSource = {
              ...workspace,
              applicationRowVersion: response.applicationRowVersion,
              latestReview: response.review,
            };
            this.draftBaseline.set(draft);
            this.draftNotice.set(
              response.confirmationInvalidated
                ? 'Draft saved. The previous confirmation is no longer current.'
                : 'Draft saved.',
            );
            this.loadApplication(true);
          },
          error: (error: unknown) => {
            if (this.handleAccessError(error, scope)) return;
            this.savingDraft.set(false);
            this.handleDraftError(error);
          },
        }),
    );
  }

  private matchesDraftResponse(
    response: CvReviewDraftResponse,
    workspace: CvReviewWorkspaceResponse,
    request: CvReviewDraftRequest,
  ): boolean {
    const review = response?.review;
    return (
      !!review &&
      sameId(response.applicationId, workspace.applicationId) &&
      sameId(response.documentId, request.documentId) &&
      sameId(response.vacancyRevisionId, request.vacancyRevisionId) &&
      validApplicationRowVersion(response.applicationRowVersion) &&
      response.applicationRowVersion !== request.applicationRowVersion &&
      response.duplicateFlags?.source === 'CurrentReview' &&
      typeof response.duplicateFlags.duplicateEmailFlag === 'boolean' &&
      typeof response.duplicateFlags.duplicatePhoneFlag === 'boolean' &&
      typeof response.hasMaterialChanges === 'boolean' &&
      response.confirmationInvalidated === (workspace.latestReview?.status === 'Confirmed') &&
      hasId(review.reviewVersionId) &&
      sameId(review.reviewerUserId, this.initialProfile?.userId ?? '') &&
      !sameNullableId(review.reviewVersionId, request.expectedReviewVersionId) &&
      sameNullableId(review.previousReviewVersionId, request.expectedReviewVersionId) &&
      sameNullableId(review.extractionRunId, request.expectedExtractionRunId) &&
      sameId(review.documentId, request.documentId) &&
      sameId(review.vacancyRevisionId, request.vacancyRevisionId) &&
      review.status === 'Draft' &&
      review.confirmedAtUtc === null &&
      review.version === (workspace.latestReview?.version ?? 0) + 1 &&
      validApplicationRowVersion(review.rowVersion) &&
      review.rowVersion !== request.expectedReviewRowVersion &&
      isCvStructuredValues(review.reviewedValues) &&
      isCvDuplicateResolution(review.duplicateResolution) &&
      draftFingerprint(draftFromReview(review)) ===
        draftFingerprint({
          values: request.values,
          duplicateResolution: request.duplicateResolution,
        })
    );
  }

  private handleDraftError(error: unknown): void {
    if (error instanceof HttpErrorResponse) {
      const body: unknown = error.error;
      const code = typeof body === 'object' && body !== null && 'code' in body ? body.code : null;
      if (error.status === 400) {
        this.serverDraftErrors.set(safeDraftErrors(body));
        this.draftError.set(
          'The server rejected the draft. Check the review fields and try again.',
        );
        return;
      }
      if (error.status === 409 && code === 'cv_review_duplicate_resolution_stale') {
        this.draftError.set('Update the duplicate acknowledgement for the changed contact.');
        return;
      }
      if (error.status === 409 && code === 'cv_review_no_changes') {
        this.draftError.set(
          'Change the reviewed values or duplicate resolution to start a new draft.',
        );
        return;
      }
      if (error.status === 409) {
        this.requireDraftRefresh('The review or its sources changed.');
        return;
      }
    }

    this.requireDraftRefresh(this.errorMessage(error, 'The draft save could not be verified.'));
  }

  private requireDraftRefresh(message: string): void {
    this.draftRefreshRequired.set(true);
    this.draftError.set(
      `${message} Refresh before saving again. Your edits are kept in this workspace.`,
    );
  }

  loadReviewHistory(page: number): void {
    const workspace = this.workspace();
    if (
      !workspace ||
      !this.hasSession() ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > MAX_REVIEW_PAGE
    )
      return;

    this.reviewHistoryOpened = true;
    this.reviewHistoryRequest?.unsubscribe();
    this.reviewHistory.set(null);
    this.inspectedReview.set(null);
    this.reviewHistoryPage.set(page);
    this.reviewHistoryError.set('');
    this.reviewHistoryLoading.set(true);
    const scope = this.scope;

    this.reviewHistoryRequest = this.reviewService
      .getHistory(workspace.applicationId, { page, pageSize: REVIEW_PAGE_SIZE })
      .pipe(timeout(REQUEST_TIMEOUT_MS))
      .subscribe({
        next: (response) => {
          if (!this.isCurrent(scope)) return;
          this.reviewHistoryLoading.set(false);
          if (!validHistoryPage(response, workspace, page)) {
            this.reviewHistoryError.set(
              'The review history could not be verified for this application.',
            );
            return;
          }
          this.reviewHistory.set(response);
        },
        error: (error: unknown) => {
          if (this.handleAccessError(error, scope)) return;
          this.reviewHistoryLoading.set(false);
          this.reviewHistoryError.set(
            this.errorMessage(error, 'Review history could not be loaded.'),
          );
        },
      });
    scope.add(this.reviewHistoryRequest);
  }

  inspectReview(id: string): void {
    if (!this.hasSession()) return;
    this.inspectedReview.set(
      this.reviewHistory()?.items.find((item) => sameId(item.reviewVersionId, id)) ?? null,
    );
  }

  findApprovedRevisions(): void {
    const workspace = this.workspace();
    if (
      !workspace ||
      !this.hasSession() ||
      this.mutationPending() ||
      this.revalidationUnavailable() ||
      this.revisionsLoading()
    )
      return;

    this.approvedRevisions.set(null);
    this.targetRevisionId.set('');
    this.revisionsLoading.set(true);
    this.revisionsError.set('');
    const scope = this.scope;
    scope.add(
      this.vacancyService
        .getRevisions(workspace.vacancyId)
        .pipe(timeout(REQUEST_TIMEOUT_MS))
        .subscribe({
          next: (response) => {
            if (!this.isCurrent(scope)) return;
            this.revisionsLoading.set(false);
            const current = this.workspace();
            const targets = current ? approvedTargets(response, current) : null;
            if (targets === null) {
              this.revisionsError.set('Approved criteria could not be verified for this vacancy.');
              return;
            }
            this.approvedRevisions.set(targets);
          },
          error: (error: unknown) => {
            if (this.handleAccessError(error, scope)) return;
            this.revisionsLoading.set(false);
            this.revisionsError.set(
              this.errorMessage(error, 'Approved criteria could not be loaded.'),
            );
          },
        }),
    );
  }

  selectApprovedRevision(id: string): void {
    if (!this.hasSession() || this.mutationPending() || this.revalidationUnavailable()) return;
    const revision = this.approvedRevisions()?.find((item) => sameId(item.vacancyRevisionId, id));
    this.targetRevisionId.set(revision?.vacancyRevisionId ?? '');
  }

  confirmSavedReview(): void {
    const workspace = this.workspace();
    const review = workspace?.latestReview;
    if (
      !workspace ||
      !review ||
      !this.hasSession() ||
      this.mutationPending() ||
      this.confirmationUnavailable()
    )
      return;
    if (
      !window.confirm(
        `Confirm saved CV review version ${review.version}? The application stage stays the same.`,
      )
    )
      return;

    this.submitReviewAction('confirm', workspace, review, workspace.reviewVacancyRevisionId);
  }

  revalidateSavedReview(): void {
    const workspace = this.workspace();
    const review = workspace?.latestReview;
    const target = this.selectedRevision();
    if (
      !workspace ||
      !review ||
      !target ||
      !this.hasSession() ||
      this.mutationPending() ||
      this.revalidationUnavailable() ||
      sameId(target.vacancyRevisionId, workspace.reviewVacancyRevisionId)
    )
      return;
    if (
      !window.confirm(
        `Start a new draft against approved vacancy revision ${target.revision}? The previous review remains in history and duplicate decisions will be reset.`,
      )
    )
      return;

    this.submitReviewAction('revalidate', workspace, review, target.vacancyRevisionId);
  }

  private submitReviewAction(
    action: ReviewAction,
    workspace: CvReviewWorkspaceResponse,
    review: CvReviewVersionResponse,
    target: string,
  ): void {
    const tokens = {
      documentId: workspace.document.documentId,
      documentVersion: workspace.document.version,
      applicationRowVersion: workspace.applicationRowVersion,
      expectedReviewVersionId: review.reviewVersionId,
      expectedReviewRowVersion: review.rowVersion,
      expectedExtractionRunId: workspace.latestExtraction?.extractionRunId ?? null,
      expectedExtractionRowVersion: workspace.latestExtraction?.rowVersion ?? null,
    };
    this.reviewAction.set(action);
    this.reviewActionError.set('');
    this.reviewActionNotice.set('');
    this.draftNotice.set('');
    const scope = this.scope;
    const result: Observable<ReviewActionResponse> =
      action === 'confirm'
        ? this.reviewService.confirmReview(workspace.applicationId, {
            ...tokens,
            vacancyRevisionId: target,
          })
        : this.reviewService.revalidateReview(workspace.applicationId, {
            ...tokens,
            currentVacancyRevisionId: workspace.reviewVacancyRevisionId,
            targetVacancyRevisionId: target,
          });

    scope.add(
      result.pipe(timeout(REQUEST_TIMEOUT_MS)).subscribe({
        next: (response) => {
          if (!this.isCurrent(scope)) return;
          this.reviewAction.set(null);
          if (!this.matchesReviewActionResponse(action, response, workspace, review, target)) {
            this.requireReviewActionRefresh('The review response could not be verified.');
            return;
          }

          const draft = draftFromReview(response.review);
          this.savedReview = response.review;
          this.draftSource = {
            ...workspace,
            latestReview: response.review,
            applicationRowVersion: response.applicationRowVersion,
            reviewVacancyRevisionId: target,
          };
          this.draftBaseline.set(draft);
          this.draft.set(draft);
          this.reviewActionNotice.set(
            action === 'confirm'
              ? `Review version ${response.review.version} confirmed.`
              : `Revalidation created draft version ${response.review.version}. Review and confirm it separately.`,
          );
          this.loadApplication(true);
        },
        error: (error: unknown) => {
          if (this.handleAccessError(error, scope)) return;
          this.reviewAction.set(null);
          if (error instanceof HttpErrorResponse && error.status === 400) {
            this.requireReviewActionRefresh(
              action === 'confirm'
                ? 'Confirmation was rejected. Recheck the saved fields and current duplicate flags.'
                : 'Revalidation was rejected. Recheck the saved review and approved criteria.',
            );
          } else {
            this.requireReviewActionRefresh(
              this.errorMessage(error, 'The review operation could not be verified.'),
            );
          }
        },
      }),
    );
  }

  private matchesReviewActionResponse(
    action: ReviewAction,
    response: ReviewActionResponse,
    workspace: CvReviewWorkspaceResponse,
    previous: CvReviewVersionResponse,
    target: string,
  ): boolean {
    const review = response?.review;
    if (
      !review ||
      !validReviewRecord(review, workspace.document.documentId) ||
      !sameId(response.applicationId, workspace.applicationId) ||
      !sameId(response.documentId, workspace.document.documentId) ||
      !sameId(review.vacancyRevisionId, target) ||
      !sameId(review.reviewerUserId, this.initialProfile?.userId ?? '') ||
      sameId(review.reviewVersionId, previous.reviewVersionId) ||
      !sameId(review.previousReviewVersionId, previous.reviewVersionId) ||
      !sameNullableId(review.extractionRunId, previous.extractionRunId) ||
      review.version !== previous.version + 1 ||
      isEarlierTimestamp(review.createdAtUtc, previous.createdAtUtc) ||
      review.rowVersion === previous.rowVersion ||
      !validApplicationRowVersion(response.applicationRowVersion) ||
      response.applicationRowVersion === workspace.applicationRowVersion ||
      response.stage !== workspace.stage ||
      response.duplicateFlags?.source !== 'CurrentReview' ||
      typeof response.duplicateFlags.duplicateEmailFlag !== 'boolean' ||
      typeof response.duplicateFlags.duplicatePhoneFlag !== 'boolean'
    )
      return false;

    if (action === 'confirm') {
      return (
        'vacancyRevisionId' in response &&
        sameId(response.vacancyRevisionId, target) &&
        review.status === 'Confirmed' &&
        review.confirmedAtUtc === review.createdAtUtc &&
        review.changedFields.length === 0 &&
        matchesDuplicateFlags(review, response.duplicateFlags) &&
        draftFingerprint(draftFromReview(review)) === draftFingerprint(draftFromReview(previous))
      );
    }

    const { emailResolution, phoneResolution, emailReason, phoneReason } =
      previous.duplicateResolution;
    const changedFields = [
      ...(emailResolution === null && emailReason === null ? [] : ['duplicateResolution.email']),
      ...(phoneResolution === null && phoneReason === null ? [] : ['duplicateResolution.phone']),
    ];
    return (
      'reviewVacancyRevisionId' in response &&
      sameId(response.applicationVacancyRevisionId, workspace.applicationVacancyRevisionId) &&
      sameId(response.previousReviewVacancyRevisionId, workspace.reviewVacancyRevisionId) &&
      sameId(response.reviewVacancyRevisionId, target) &&
      response.requiresConfirmation === true &&
      response.confirmationInvalidated === (previous.status === 'Confirmed') &&
      review.status === 'Draft' &&
      JSON.stringify(review.changedFields) === JSON.stringify(changedFields) &&
      draftFingerprint(draftFromReview(review)) ===
        draftFingerprint({
          values: previous.reviewedValues,
          duplicateResolution: EMPTY_DRAFT.duplicateResolution,
        })
    );
  }

  private requireReviewActionRefresh(message: string): void {
    this.draftRefreshRequired.set(true);
    this.reviewActionError.set(`${message} Refresh the workspace before trying again.`);
  }

  canLeave(): boolean {
    if (!this.hasSession()) return true;
    if (this.mutationPending()) return false;
    return (
      !(this.draftDirty() || this.draftRefreshRequired()) ||
      window.confirm('Leave CV Review? Unsaved edits will be lost.')
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (
      this.hasSession() &&
      (this.mutationPending() || this.draftDirty() || this.draftRefreshRequired())
    ) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  private loadHistory(workspace: CvReviewWorkspaceResponse, scope: Subscription): void {
    this.historyLoading.set(true);
    scope.add(
      this.extractionService
        .listRuns(workspace.applicationId)
        .pipe(timeout(REQUEST_TIMEOUT_MS))
        .subscribe({
          next: (runs) => {
            if (!this.isCurrent(scope)) return;
            this.historyLoading.set(false);
            const reportedLatest = workspace.latestExtraction;
            if (
              !Array.isArray(runs) ||
              runs.some((run) => !this.matchesRun(run, workspace)) ||
              new Set(runs.map((run) => run.id.toLowerCase())).size !== runs.length ||
              new Set(runs.map((run) => run.version)).size !== runs.length ||
              (reportedLatest &&
                !runs.some(
                  (run) =>
                    sameId(run.id, reportedLatest.extractionRunId) &&
                    run.version === reportedLatest.version,
                ))
            ) {
              this.extractionMessage.set(RUN_MISMATCH);
              return;
            }

            this.runs.set([...runs].sort((a, b) => b.version - a.version));
            this.historyAvailable.set(true);
            const latest = this.runs()[0];
            if (!latest) return;

            if (isActive(latest.status)) {
              this.selectedRunId.set(latest.id);
              this.selectedRun.set(latest);
              this.poll(latest, workspace, scope);
            } else {
              this.viewResult(latest.id);
              if (!this.hasCurrentExtraction(workspace))
                this.refreshExtractionSource(workspace, scope);
            }
          },
          error: (error: unknown) => {
            if (this.handleAccessError(error, scope)) return;
            this.historyLoading.set(false);
            this.extractionMessage.set(
              this.errorMessage(error, 'Extraction history could not be loaded.'),
            );
          },
        }),
    );
  }

  queueExtraction(): void {
    const workspace = this.workspace();
    if (!workspace || !this.canQueue()) return;

    this.queuing.set(true);
    this.extractionMessage.set('');
    const scope = this.scope;
    scope.add(
      this.extractionService
        .queueExtraction(workspace.applicationId)
        .pipe(timeout(REQUEST_TIMEOUT_MS))
        .subscribe({
          next: (run) => {
            if (!this.isCurrent(scope)) return;
            this.queuing.set(false);
            const latest = this.latest();
            if (
              !this.matchesRun(run, workspace) ||
              run.status !== 'Queued' ||
              (latest && run.version <= latest.version) ||
              this.runs().some((item) => sameId(run.id, item.id))
            ) {
              this.requireRefresh('The queue response could not be verified.');
              return;
            }

            this.resultRequest?.unsubscribe();
            this.resultLoading.set(false);
            this.resultError.set('');
            this.selectedRunId.set(run.id);
            this.selectedRun.set(run);
            this.updateRun(run);
            this.poll(run, workspace, scope);
          },
          error: (error: unknown) => {
            if (this.handleAccessError(error, scope)) return;
            this.queuing.set(false);
            this.requireRefresh(
              this.errorMessage(error, 'The extraction request could not be verified.'),
            );
          },
        }),
    );
  }

  viewResult(runId: string): void {
    const workspace = this.workspace();
    const run = this.runs().find((item) => sameId(item.id, runId));
    if (!workspace || !run || !this.hasSession()) return;

    this.resultRequest?.unsubscribe();
    this.selectedRunId.set(run.id);
    this.resultError.set('');
    if (this.polling() && this.runs()[0] === run) {
      this.selectedRun.set(run);
      this.resultLoading.set(false);
      return;
    }

    this.selectedRun.set(null);
    this.resultLoading.set(true);
    const scope = this.scope;
    this.resultRequest = this.readResult(run, workspace).subscribe({
      next: (result) => {
        if (!this.isCurrent(scope) || this.selectedRunId() !== run.id) return;
        this.resultLoading.set(false);
        this.selectedRun.set(result);
      },
      error: (error: unknown) => {
        if (this.handleAccessError(error, scope) || this.selectedRunId() !== run.id) return;
        this.resultLoading.set(false);
        this.resultError.set(
          this.errorMessage(error, 'The selected extraction result could not be loaded.'),
        );
      },
    });
    scope.add(this.resultRequest);
  }

  private readResult(run: CvExtractionResponse, workspace: CvReviewWorkspaceResponse) {
    return this.extractionService.getResult(run.id).pipe(
      timeout(REQUEST_TIMEOUT_MS),
      map((result) => {
        if (
          !this.matchesRun(result, workspace) ||
          !sameId(result.id, run.id) ||
          result.version !== run.version
        ) {
          throw new Error(RUN_MISMATCH);
        }
        return { ...result, id: run.id };
      }),
    );
  }

  private poll(
    run: CvExtractionResponse,
    workspace: CvReviewWorkspaceResponse,
    scope: Subscription,
  ): void {
    this.polling.set(true);
    scope.add(
      timer(POLL_INTERVAL_MS, POLL_INTERVAL_MS)
        .pipe(
          takeWhile(() => this.isCurrent(scope)),
          exhaustMap(() => this.readResult(run, workspace)),
          takeUntil(timer(POLL_WINDOW_MS)),
          takeWhile((result) => isActive(result.status), true),
        )
        .subscribe({
          next: (result) => {
            if (!this.isCurrent(scope)) return;
            this.updateRun(result);
            if (this.selectedRunId() === run.id) {
              this.selectedRun.set(result);
            }
          },
          complete: () => {
            if (!this.isCurrent(scope)) return;
            this.polling.set(false);
            if (isActive(this.latest()?.status)) {
              this.requireRefresh('Automatic status checks have stopped.');
            } else if (!this.hasCurrentExtraction(workspace)) {
              this.refreshExtractionSource(workspace, scope);
            }
          },
          error: (error: unknown) => {
            if (this.handleAccessError(error, scope)) return;
            this.polling.set(false);
            this.requireRefresh(
              this.errorMessage(error, 'Extraction status could not be checked.'),
            );
          },
        }),
    );
  }

  private refreshExtractionSource(workspace: CvReviewWorkspaceResponse, scope: Subscription): void {
    this.updatingDraftSource.set(true);
    scope.add(
      this.reviewService
        .getWorkspace(workspace.applicationId)
        .pipe(timeout(REQUEST_TIMEOUT_MS))
        .subscribe({
          next: (updated) => {
            if (!this.isCurrent(scope)) return;
            this.updatingDraftSource.set(false);
            if (
              !sameId(updated?.document?.documentId, workspace.document.documentId) ||
              !this.hasCurrentExtraction(updated) ||
              !this.acceptWorkspace(updated, workspace.applicationId)
            ) {
              this.requireDraftRefresh('The updated review sources could not be verified.');
            }
          },
          error: (error: unknown) => {
            if (this.handleAccessError(error, scope)) return;
            this.updatingDraftSource.set(false);
            this.requireDraftRefresh(
              this.errorMessage(error, 'The updated review sources could not be loaded.'),
            );
          },
        }),
    );
  }

  extractionLabel(status: CvExtractionStatus): string {
    return EXTRACTION_LABELS[status] ?? 'Unknown status';
  }

  private matchesRun(run: CvExtractionResponse, workspace: CvReviewWorkspaceResponse): boolean {
    return (
      hasId(run?.id) &&
      sameId(run.applicationId, workspace.applicationId) &&
      sameId(run.documentId, workspace.document.documentId) &&
      Number.isSafeInteger(run.version) &&
      run.version > 0 &&
      Object.hasOwn(EXTRACTION_LABELS, run.status)
    );
  }

  private updateRun(run: CvExtractionResponse): void {
    this.runs.update((runs) => [
      { ...run, result: null, evidence: null },
      ...runs.filter((item) => !sameId(item.id, run.id)),
    ]);
  }

  private isCurrent(scope: Subscription): boolean {
    return this.scope === scope && !scope.closed && this.hasSession();
  }

  private handleAccessError(error: unknown, scope: Subscription): boolean {
    if (this.scope !== scope || scope.closed) return true;
    if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
      this.clearPrivateData();
      this.accessError.set(this.errorMessage(error, 'CV review access is unavailable.'));
      return true;
    }
    return !this.hasSession();
  }

  private requireRefresh(message: string): void {
    this.refreshRequired.set(true);
    this.extractionMessage.set(`${message} Refresh before starting another extraction.`);
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      switch (error.status) {
        case 0:
          return 'The server could not be reached.';
        case 401:
          return 'Your session has expired. Sign in again to review this CV.';
        case 403:
          return 'You do not have access to this CV review.';
        case 404:
          return 'The requested application or extraction run is unavailable.';
        case 409:
          return 'The application or extraction status has changed.';
        case 503:
          return 'This service is temporarily unavailable.';
        default:
          return fallback;
      }
    }
    return error instanceof Error && error.message === RUN_MISMATCH ? RUN_MISMATCH : fallback;
  }

  private clearPrivateData(): void {
    this.clearWorkspace();
    this.reviewHistoryOpened = false;
    this.reviewAction.set(null);
    this.reviewActionError.set('');
    this.reviewActionNotice.set('');
    this.draftSource = null;
    this.savedReview = null;
    this.draftBaseline.set(EMPTY_DRAFT);
    this.draft.set(null);
    this.savingDraft.set(false);
    this.draftRefreshRequired.set(false);
    this.reconcileDraft.set(false);
    this.showDraftValidation.set(false);
    this.serverDraftErrors.set({});
    this.draftNotice.set('');
    this.draftError.set('');
  }

  private clearWorkspace(): void {
    this.scope.unsubscribe();
    this.scope = new Subscription();
    this.resultRequest = undefined;
    this.reviewHistoryRequest = undefined;
    this.reviewHistory.set(null);
    this.reviewHistoryLoading.set(false);
    this.reviewHistoryError.set('');
    this.reviewHistoryPage.set(1);
    this.inspectedReview.set(null);
    this.approvedRevisions.set(null);
    this.targetRevisionId.set('');
    this.revisionsLoading.set(false);
    this.revisionsError.set('');
    this.workspace.set(null);
    this.runs.set([]);
    this.selectedRun.set(null);
    this.selectedRunId.set(null);
    this.loading.set(false);
    this.historyLoading.set(false);
    this.historyAvailable.set(false);
    this.resultLoading.set(false);
    this.queuing.set(false);
    this.polling.set(false);
    this.refreshRequired.set(false);
    this.workspaceError.set('');
    this.extractionMessage.set('');
    this.resultError.set('');
    this.updatingDraftSource.set(false);
  }
}
