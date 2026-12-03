import { DatePipe, NgTemplateOutlet } from '@angular/common';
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
  finalize,
  map,
  Observable,
  Subscription,
  takeUntil,
  takeWhile,
  timeout,
  timer,
} from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ApplicationService } from '../applications/application.service';
import { applicationStageLabel } from '../applications/application-stages';
import { hasId, sameId } from '../cv-review/cv-review-lifecycle';
import type {
  AiAnalysisResponse,
  AiConfigurationStatus,
  AiInputResponse,
  StartAiAnalysisRequest,
} from './ai-analysis.models';
import { AiAnalysisService } from './ai-analysis.service';
import {
  aiError,
  aiMessage,
  BAD_AI_RESPONSE,
  isAccessError,
  startRequest,
} from './ai-analysis.validation';

const POLL_INTERVAL = 3_000;
const POLL_WINDOW = 60_000;
const TIMEOUT = 15_000;

function active(run: AiAnalysisResponse): boolean {
  return run.status === 'Queued' || run.status === 'Processing';
}

function sameSource(
  run: AiAnalysisResponse,
  source: StartAiAnalysisRequest | AiAnalysisResponse,
): boolean {
  return (
    sameId(run.documentId, source.documentId) &&
    sameId(run.vacancyRevisionId, source.vacancyRevisionId) &&
    sameId(run.cvReviewVersionId, source.cvReviewVersionId) &&
    sameId(run.cvMatchRunId, source.cvMatchRunId) &&
    sameId(run.processingPolicyId, source.processingPolicyId) &&
    sameId(run.applicationConsentId, source.applicationConsentId) &&
    run.inputSha256Hash.toLowerCase() === source.inputSha256Hash.toLowerCase() &&
    run.provider === source.provider &&
    run.model === source.model &&
    run.modelDigest.toLowerCase() === source.modelDigest.toLowerCase() &&
    run.promptVersion === source.promptVersion &&
    run.inputSchemaVersion === source.inputSchemaVersion &&
    run.outputSchemaVersion === source.outputSchemaVersion
  );
}

@Component({
  selector: 'app-ai-analysis-workspace',
  imports: [DatePipe, NgTemplateOutlet, RouterLink],
  templateUrl: './ai-analysis-workspace.html',
  styleUrl: './ai-analysis-workspace.scss',
})
export class AiAnalysisWorkspace implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly api = inject(AiAnalysisService);
  private readonly applications = inject(ApplicationService);
  private readonly route = inject(ActivatedRoute);
  private readonly actor = this.auth.profile();
  private requests = new Subscription();
  private routeRequest?: Subscription;
  private detailRequest?: Subscription;

  readonly applicationId = signal('');
  readonly context = signal<{ jobTitle: string; stage: string; documentId: string } | null>(null);
  readonly configuration = signal<AiConfigurationStatus | null>(null);
  readonly input = signal<AiInputResponse | null>(null);
  readonly history = signal<readonly AiAnalysisResponse[] | null>(null);
  readonly selected = signal<AiAnalysisResponse | null>(null);
  readonly selectedId = signal('');
  readonly loading = signal(0);
  readonly starting = signal(false);
  readonly detailsLoading = signal(false);
  readonly polling = signal(false);
  readonly refreshRequired = signal(false);
  readonly errors = signal<Readonly<Record<string, string>>>({});
  readonly accessError = signal('');
  readonly statusMessage = signal('');
  readonly stageLabel = applicationStageLabel;

  readonly readinessMessage = computed(() => {
    const config = this.configuration();
    return config
      ? aiMessage(
          config.readinessCode,
          config.ready
            ? 'Backend configuration is ready.'
            : 'AI configuration is not ready. Review the backend settings with your HR360 administrator.',
        )
      : '';
  });
  readonly authorizationMessage = computed(() => {
    const input = this.input();
    return input
      ? aiMessage(
          input.authorizationCode,
          input.canStartAnalysis
            ? 'The backend verified consent, policy and matching prerequisites for this input.'
            : 'The backend has withheld permission for this input. Check the current policy, consent and provider.',
        )
      : '';
  });
  private readonly eligibleRequest = computed(() => {
    const input = this.input();
    const config = this.configuration();
    const context = this.context();
    if (
      !input ||
      !config?.ready ||
      !context ||
      !sameId(input.documentId, context.documentId) ||
      config.provider !== input.provider ||
      config.model !== input.model ||
      config.modelDigest?.toLowerCase() !== input.modelDigest?.toLowerCase() ||
      config.promptVersion !== input.promptVersion ||
      config.inputSchemaVersion !== input.inputSchemaVersion ||
      config.outputSchemaVersion !== input.outputSchemaVersion ||
      !config.consentNotice ||
      !sameId(input.processingPolicyId, config.consentNotice.processingPolicyId)
    )
      return null;
    return startRequest(input);
  });
  readonly activeRun = computed(() => this.history()?.find(active));
  readonly canStart = computed(
    () =>
      this.hasSession() &&
      !this.loading() &&
      !this.starting() &&
      !this.refreshRequired() &&
      !!this.history() &&
      !this.activeRun() &&
      !!this.eligibleRequest(),
  );
  readonly currentInput = computed(() => (this.eligibleRequest() ? this.input() : null));
  readonly selectedStaleReasons = computed(() => {
    const run = this.selected();
    if (!run) return [];
    const summary = this.history()?.find((item) => item.id === run.id);
    const reasons = new Set([...(summary?.staleReasons ?? []), ...run.staleReasons]);
    const input = this.input();
    if (input) {
      if (!sameId(run.cvMatchRunId, input.cvMatchRunId)) reasons.add('matching_run_changed');
      if (!sameId(run.cvReviewVersionId, input.cvReviewVersionId))
        reasons.add('review_version_changed');
      if (!sameId(run.vacancyRevisionId, input.vacancyRevisionId))
        reasons.add('vacancy_revision_changed');
      if (!sameId(run.documentId, input.documentId)) reasons.add('document_changed');
      if (run.inputSha256Hash.toLowerCase() !== input.inputSha256Hash.toLowerCase())
        reasons.add('ai_input_changed');
      if (input.canStartAnalysis && !sameId(input.applicationConsentId, run.applicationConsentId))
        reasons.add('ai_consent_changed');
      if (input.canStartAnalysis && !sameId(input.processingPolicyId, run.processingPolicyId))
        reasons.add('ai_processing_policy_changed');
    }
    return [...reasons];
  });

  constructor() {
    effect(() => {
      if (!this.hasSession()) this.clear();
    });
  }

  hasSession(): boolean {
    const profile = this.auth.profile();
    return (
      this.auth.isAuthenticated() &&
      profile !== null &&
      profile === this.actor &&
      profile.role === 'HRManager' &&
      profile.isActive &&
      profile.emailConfirmed &&
      !this.accessError()
    );
  }

  ngOnInit(): void {
    this.routeRequest = this.route.paramMap.subscribe((params) => {
      this.applicationId.set(params.get('applicationId') ?? '');
      this.load(false);
    });
  }

  ngOnDestroy(): void {
    this.routeRequest?.unsubscribe();
    this.clear();
    this.requests.unsubscribe();
  }

  canLeave(): boolean {
    return !this.hasSession() || !this.starting();
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (!this.canLeave()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  refresh(): void {
    if (!this.starting() && this.hasSession()) this.load(this.refreshRequired());
  }

  private load(reconcile: boolean): void {
    this.clear();
    this.refreshRequired.set(reconcile);
    if (!this.hasSession()) return;
    const id = this.applicationId();
    if (!hasId(id)) {
      this.setError('Application', 'This application link is invalid.');
      return;
    }

    this.loading.set(4);
    this.loadPart(
      'Application',
      this.applications.getDetails(id).pipe(
        map((item) => {
          if (
            !sameId(item?.applicationId, id) ||
            !hasId(item.documentId) ||
            typeof item.jobTitle !== 'string' ||
            typeof item.stage !== 'string'
          )
            throw BAD_AI_RESPONSE;
          return { jobTitle: item.jobTitle, stage: item.stage, documentId: item.documentId };
        }),
      ),
      (item) => this.context.set(item),
    );
    this.loadPart('Configuration', this.api.configuration(), (value) =>
      this.configuration.set(value),
    );
    this.loadPart('Prepared input', this.api.preparedInput(id), (value) => this.input.set(value));
    this.loadPart('Analysis history', this.api.history(id), (value) => {
      this.history.set(value);
      if (reconcile)
        this.statusMessage.set(
          'Analysis history refreshed. Review the runs before making another request.',
        );
      this.refreshRequired.set(false);
      const running = value.find(active);
      if (running) {
        this.selectMetadata(running);
        this.poll(running);
      } else if (value[0]) {
        this.inspect(value[0].id);
      }
    });
  }

  private loadPart<T>(label: string, source: Observable<T>, accept: (value: T) => void): void {
    this.watch(
      source,
      (value) => {
        this.loading.update((count) => count - 1);
        accept(value);
      },
      (error) => {
        this.loading.update((count) => count - 1);
        this.setError(
          label,
          aiError(error, 'This information could not be loaded. Refresh to try again.'),
        );
      },
    );
  }

  requestAnalysis(): void {
    const request = this.eligibleRequest();
    if (!request || !this.canStart()) return;
    if (
      !window.confirm(
        'Request analysis of the prepared input using the backend-approved provider? Recruitment decisions remain with authorized humans.',
      )
    )
      return;
    const source = this.input()!;
    const existing = this.history()!;
    this.starting.set(true);
    this.setError('Request', '');
    this.statusMessage.set('');
    this.watch(
      this.api.start(this.applicationId(), request),
      (run) => {
        this.starting.set(false);
        if (
          !sameSource(run, request) ||
          run.sourceSha256Hash.toLowerCase() !== source.sourceSha256Hash.toLowerCase() ||
          !sameId(run.requestedByUserId, this.actor?.userId ?? '') ||
          existing.some((item) => sameId(item.id, run.id)) ||
          run.version !== (existing[0]?.version ?? 0) + 1
        ) {
          this.requestFailed(BAD_AI_RESPONSE);
          return;
        }
        this.history.set([run, ...existing]);
        this.selectMetadata(run);
        this.statusMessage.set(`Analysis version ${run.version} queued.`);
        this.poll(run);
      },
      (error) => this.requestFailed(error),
    );
  }

  private requestFailed(error: unknown): void {
    this.starting.set(false);
    this.refreshRequired.set(true);
    this.input.set(null);
    this.detailRequest?.unsubscribe();
    this.selected.set(null);
    this.selectedId.set('');
    this.detailsLoading.set(false);
    this.setError(
      'Request',
      `${aiError(error, 'The analysis request outcome could not be verified.')} Refresh and check analysis history before trying again.`,
    );
  }

  inspect(id: string): void {
    const run = this.history()?.find((item) => sameId(item.id, id));
    if (!run || !this.hasSession() || this.starting() || this.refreshRequired()) return;
    this.selectMetadata(run);
    if (active(run) && this.polling() && this.activeRun()?.id === run.id) return;
    this.detailsLoading.set(true);
    this.detailRequest = this.watch(
      this.readDetails(run),
      (detail) => {
        this.detailsLoading.set(false);
        this.updateRun(detail);
      },
      (error) => {
        this.detailsLoading.set(false);
        this.setError('Analysis details', aiError(error, 'Analysis details could not be loaded.'));
      },
    );
  }

  private selectMetadata(run: AiAnalysisResponse): void {
    this.detailRequest?.unsubscribe();
    this.detailsLoading.set(false);
    this.setError('Analysis details', '');
    this.selectedId.set(run.id);
    this.selected.set(run);
  }

  private readDetails(run: AiAnalysisResponse) {
    return this.api.details(run.applicationId, run.id).pipe(
      map((detail) => {
        if (
          !sameSource(detail, run) ||
          detail.version !== run.version ||
          detail.createdAtUtc !== run.createdAtUtc ||
          !sameId(detail.requestedByUserId, run.requestedByUserId) ||
          detail.sourceSha256Hash.toLowerCase() !== run.sourceSha256Hash.toLowerCase()
        )
          throw BAD_AI_RESPONSE;
        return detail;
      }),
    );
  }

  private updateRun(detail: AiAnalysisResponse): void {
    const { id } = detail;
    this.history.update(
      (runs) =>
        runs?.map((run) =>
          run.id === id
            ? {
                ...detail,
                input: null,
                result: null,
                criterionReferences: null,
                evidenceReferences: null,
              }
            : run,
        ) ?? null,
    );
    if (this.selectedId() === id) this.selected.set(detail);
  }

  private poll(run: AiAnalysisResponse): void {
    this.polling.set(true);
    const scope = this.requests;
    this.watch(
      timer(POLL_INTERVAL, POLL_INTERVAL).pipe(
        takeWhile(() => this.hasSession()),
        exhaustMap(() => this.readDetails(run)),
        takeUntil(timer(POLL_WINDOW)),
        takeWhile(active, true),
        finalize(() => {
          if (scope.closed || !this.hasSession()) return;
          this.polling.set(false);
          if (this.activeRun())
            this.statusMessage.set(
              'Automatic status checks stopped. Refresh the workspace for current status.',
            );
        }),
      ),
      (detail) => {
        this.updateRun(detail);
        if (!active(detail))
          this.statusMessage.set(
            `Analysis version ${detail.version} is ${detail.status.toLowerCase()}.`,
          );
      },
      (error) =>
        this.setError(
          'Analysis details',
          aiError(error, 'Automatic status checks could not continue.'),
        ),
    );
  }

  reason(code: string): string {
    return aiMessage(code, 'The backend reported an AI prerequisite or source change.');
  }

  failure(code: string): string {
    return aiMessage(
      code,
      'The backend could not complete this analysis. Review readiness and sources before making another request.',
    );
  }

  private watch<T>(
    source: Observable<T>,
    next: (value: T) => void,
    fail: (error: unknown) => void,
  ): Subscription {
    const scope = this.requests;
    if (!this.hasSession()) return Subscription.EMPTY;
    const child = source.pipe(timeout(TIMEOUT)).subscribe({
      next: (value) => {
        if (!scope.closed && this.hasSession()) next(value);
      },
      error: (error: unknown) => {
        if (scope.closed) return;
        if (isAccessError(error)) {
          this.accessError.set(aiError(error, 'Your HR session cannot access AI analysis.'));
          this.clear();
        } else if (this.hasSession()) {
          fail(error);
        }
      },
    });
    scope.add(child);
    return child;
  }

  private setError(label: string, error: string): void {
    this.errors.update((errors) => ({ ...errors, [label]: error }));
  }

  private clear(): void {
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.context.set(null);
    this.configuration.set(null);
    this.input.set(null);
    this.history.set(null);
    this.selected.set(null);
    this.selectedId.set('');
    this.loading.set(0);
    this.starting.set(false);
    this.detailsLoading.set(false);
    this.polling.set(false);
    this.refreshRequired.set(false);
    this.errors.set({});
    this.statusMessage.set('');
  }
}
