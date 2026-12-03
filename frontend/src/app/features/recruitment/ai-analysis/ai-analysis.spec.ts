
import { of as notificationOf } from 'rxjs';
import { NotificationApiService } from '../../access/services/notification-api.service';

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
  RouteReuseStrategy,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../../../app.routes';
import type { UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { VacancyRouteReuseStrategy } from '../vacancies/vacancy-route-reuse.strategy';
import { AiAnalysisService } from './ai-analysis.service';
import { AiAnalysisWorkspace } from './ai-analysis-workspace';
import type {
  AiAnalysisResponse,
  AiConfigurationStatus,
  AiInputResponse,
  StartAiAnalysisRequest,
} from './ai-analysis.models';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [APP, OTHER, DOC, REVISION, REVIEW, MATCH, POLICY, CONSENT, RUN, ACTOR, CRITERION] =
  Array.from({ length: 11 }, (_, index) => id(index + 1));
const BASE = `/api/v1/applications/${APP}`;
const CONFIG = '/api/v1/ai/configuration-status';
const INPUT = `${BASE}/ai-input`;
const HISTORY = `${BASE}/analyses`;
const DETAIL = `/api/v1/analyses/${RUN}`;
const ROUTE = `/workspace/recruitment/applications/${APP}/ai-analysis`;
const DATE = '2026-12-02T12:00:00Z';
const HASH = 'a'.repeat(64);
const envelope = (data: object) => ({
  success: true,
  code: 'success',
  message: 'Request completed.',
  data,
});
const profile: UserProfile = {
  userId: ACTOR,
  fullName: 'Reviewer',
  role: 'HRManager',
  email: 'hr@example.test',
  phoneNumber: null,
  isActive: true,
  emailConfirmed: true,
};

const request: StartAiAnalysisRequest = {
  documentId: DOC,
  vacancyRevisionId: REVISION,
  cvReviewVersionId: REVIEW,
  cvMatchRunId: MATCH,
  processingPolicyId: POLICY,
  applicationConsentId: CONSENT,
  inputSha256Hash: HASH,
  provider: 'Ollama',
  model: 'test-model',
  modelDigest: HASH,
  promptVersion: 'nexahr-evidence-analysis-v1',
  inputSchemaVersion: 1,
  outputSchemaVersion: 1,
};
const config: AiConfigurationStatus = {
  enabled: true,
  ready: true,
  readinessCode: 'success',
  provider: request.provider,
  model: request.model,
  modelDigest: HASH,
  promptVersion: request.promptVersion,
  inputSchemaVersion: 1,
  outputSchemaVersion: 1,
  consentNotice: {
    provider: request.provider,
    processingPolicyId: POLICY,
    policyVersion: 1,
    textVersion: 'ai-consent-v1-policy-1',
    processingPurpose: 'Optional skills analysis',
    dataCategories: 'Skill criteria',
    providerRetention: 'No retention',
    providerTrainingAllowed: false,
    providerAccessPolicy: 'Restricted',
    processingLocation: 'Local',
    isOptional: true,
  },
  manualReviewAvailable: true,
  ruleBasedMatchingAvailable: true,
};
const prepared: AiInputResponse = {
  ...request,
  applicationId: APP,
  sourceSha256Hash: HASH,
  canStartAnalysis: true,
  authorizationCode: 'success',
  input: {
    schemaVersion: 1,
    criteria: [{ criterionId: 'C1', kind: 'RequiredSkill', label: 'SQL' }],
    evidence: [{ criterionId: 'C1', evidenceId: 'E1' }],
  },
  criterionReferences: [{ criterionId: 'C1', sourceCriterionId: CRITERION }],
  evidenceReferences: [{ evidenceId: 'E1', sourceCriterionId: CRITERION }],
  requiresHumanReview: true,
};
const queued: AiAnalysisResponse = {
  ...request,
  id: RUN,
  applicationId: APP,
  version: 1,
  sourceSha256Hash: HASH,
  status: 'Queued',
  isStale: false,
  staleReasons: [],
  attemptCount: 0,
  failureCode: null,
  requestedByUserId: ACTOR,
  createdAtUtc: DATE,
  startedAtUtc: null,
  completedAtUtc: null,
  requiresHumanReview: true,
  input: null,
  result: null,
  criterionReferences: null,
  evidenceReferences: null,
};
const ready: AiAnalysisResponse = {
  ...queued,
  status: 'Ready',
  startedAtUtc: DATE,
  completedAtUtc: DATE,
  attemptCount: 1,
  input: prepared.input,
  criterionReferences: prepared.criterionReferences,
  evidenceReferences: prepared.evidenceReferences,
  result: {
    schemaVersion: 1,
    strengths: [
      { criterionId: 'C1', evidenceId: 'E1', summary: 'Reviewed CV evidence supports SQL.' },
    ],
    gaps: [],
    interviewSuggestions: [{ criterionId: 'C1', question: 'How would you apply SQL?' }],
    requiresHumanReview: true,
  },
};
const readyMetadata = {
  ...queued,
  status: 'Ready',
  startedAtUtc: DATE,
  completedAtUtc: DATE,
  attemptCount: 1,
};
const application = {
  applicationId: APP,
  documentId: DOC,
  jobTitle: 'Engineer',
  stage: 'Shortlisted',
};

describe('AI analysis API and workspace', () => {
  const actor = signal<UserProfile | null>(null);
  let http: HttpTestingController;
  let api: AiAnalysisService;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  beforeEach(() => {
    actor.set(profile);
    params = new BehaviorSubject(convertToParamMap({ applicationId: APP }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { profile: actor, isAuthenticated: () => actor() !== null },
        },
        { provide: ActivatedRoute, useValue: { paramMap: params } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(AiAnalysisService);
  });
  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('loads the HR configuration envelope from the exact route', async () => {
    const response = firstValueFrom(api.configuration());
    http.expectOne({ method: 'GET', url: CONFIG }).flush(envelope(config));
    expect(await response).toEqual(config);
  });
  it('loads authorized prepared input from the application route', async () => {
    const response = firstValueFrom(api.preparedInput(APP));
    http.expectOne({ method: 'GET', url: INPUT }).flush(envelope(prepared));
    expect(await response).toEqual(prepared);
  });
  it('posts only source, consent and model tokens and requires a queued 202 envelope', async () => {
    const response = firstValueFrom(
      api.start(APP, { ...request, ...{ candidateName: 'Unsent name', input: prepared.input } }),
    );
    const post = http.expectOne({ method: 'POST', url: HISTORY });
    expect(post.request.body).toEqual(request);
    post.flush(envelope(queued), { status: 202, statusText: 'Accepted' });
    expect(await response).toEqual(queued);
  });
  it('reads descending metadata history without pagination', async () => {
    const history = [{ ...queued, version: 2, id: OTHER }, readyMetadata];
    const response = firstValueFrom(api.history(APP));
    http.expectOne({ method: 'GET', url: HISTORY }).flush(envelope(history));
    expect(await response).toEqual(history);
  });
  it('reads analysis details using the top-level route', async () => {
    const response = firstValueFrom(api.details(APP, RUN));
    http.expectOne({ method: 'GET', url: DETAIL }).flush(envelope(ready));
    expect(await response).toEqual(ready);
  });
  it('rejects a candidate-only configuration envelope', async () => {
    const assertion = expect(firstValueFrom(api.configuration())).rejects.toThrow(
      'could not be verified',
    );
    http.expectOne(CONFIG).flush(envelope({ consentNotice: config.consentNotice }));
    await assertion;
  });
  it('rejects incorrect or dangling input evidence', async () => {
    const assertion = expect(firstValueFrom(api.preparedInput(APP))).rejects.toThrow(
      'could not be verified',
    );
    http.expectOne(INPUT).flush(
      envelope({
        ...prepared,
        evidenceReferences: [{ evidenceId: 'E1', sourceCriterionId: OTHER }],
      }),
    );
    await assertion;
  });
  it('rejects a successful status other than 202 for a start', async () => {
    const assertion = expect(firstValueFrom(api.start(APP, request))).rejects.toThrow(
      'could not be verified',
    );
    http.expectOne(HISTORY).flush(envelope(queued));
    await assertion;
  });
  it.each([
    { ...ready, id: OTHER },
    { ...ready, applicationId: OTHER },
    { ...ready, status: 'Complete' },
    { ...ready, result: { ...ready.result, requiresHumanReview: false } },
  ])('rejects mismatched or malformed details', async (body) => {
    const assertion = expect(firstValueFrom(api.details(APP, RUN))).rejects.toThrow(
      'could not be verified',
    );
    http.expectOne(DETAIL).flush(envelope(body));
    await assertion;
  });
  it('rejects detailed or incorrectly ordered history records', async () => {
    const assertion = expect(firstValueFrom(api.history(APP))).rejects.toThrow(
      'could not be verified',
    );
    http.expectOne(HISTORY).flush(envelope([ready]));
    await assertion;
  });

  function create() {
    const fixture = TestBed.createComponent(AiAnalysisWorkspace);
    fixture.detectChanges();
    return fixture;
  }
  function load({ settings = config, input = prepared, history = [] as object[] } = {}): void {
    http.expectOne(BASE).flush(application);
    http.expectOne(CONFIG).flush(envelope(settings));
    http.expectOne(INPUT).flush(envelope(input));
    http.expectOne({ method: 'GET', url: HISTORY }).flush(envelope(history));
  }
  function html(fixture: ReturnType<typeof create>): string {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  it('shows disabled configuration and never starts automatically', () => {
    const fixture = create();
    load({
      settings: {
        ...config,
        enabled: false,
        ready: false,
        readinessCode: 'ai_disabled',
        provider: null,
        model: null,
        modelDigest: null,
        consentNotice: null,
      },
      input: {
        ...prepared,
        canStartAnalysis: false,
        authorizationCode: 'ai_disabled',
        provider: null,
        model: null,
        modelDigest: null,
        processingPolicyId: null,
        applicationConsentId: null,
      },
    });
    expect(html(fixture)).toContain('AI processing is disabled');
    expect(fixture.componentInstance.canStart()).toBe(false);
    expect(fixture.componentInstance.currentInput()).toBeNull();
    http.expectNone({ method: 'POST', url: HISTORY });
  });
  it.each([
    'ai_consent_required',
    'ai_consent_revoked',
    'ai_consent_outdated',
    'ai_policy_not_approved',
    'ai_provider_unavailable',
  ])('blocks requests with authorization code %s', (authorizationCode) => {
    const fixture = create();
    load({ input: { ...prepared, authorizationCode, canStartAnalysis: false } });
    fixture.componentInstance.requestAnalysis();
    expect(fixture.componentInstance.canStart()).toBe(false);
    expect(fixture.componentInstance.currentInput()).toBeNull();
    expect(fixture.componentInstance.authorizationMessage()).not.toContain(authorizationCode);
    http.expectNone({ method: 'POST', url: HISTORY });
  });
  it.each([
    'matching_run_required',
    'matching_run_stale',
    'confirmed_review_required',
    'application_not_eligible_for_ai',
  ])('blocks input when the backend reports %s', (code) => {
    const fixture = create();
    http.expectOne(BASE).flush(application);
    http.expectOne(CONFIG).flush(envelope(config));
    http
      .expectOne(INPUT)
      .flush({ code, message: 'private diagnostic' }, { status: 409, statusText: 'Conflict' });
    http.expectOne(HISTORY).flush(envelope([]));
    expect(fixture.componentInstance.canStart()).toBe(false);
    expect(html(fixture)).not.toContain('private diagnostic');
    expect(fixture.componentInstance.errors()['Prepared input']).toBeTruthy();
  });
  it('requires explicit confirmation, prevents duplicate requests and polls to a verified ready result', () => {
    vi.useFakeTimers();
    const dialog = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const fixture = create();
    load();
    const component = fixture.componentInstance;
    expect(html(fixture)).toContain('E1 supports C1');
    component.requestAnalysis();
    http.expectNone({ method: 'POST', url: HISTORY });
    dialog.mockReturnValue(true);
    component.requestAnalysis();
    component.requestAnalysis();
    const post = http.expectOne({ method: 'POST', url: HISTORY });
    expect(component.canLeave()).toBe(false);
    post.flush(envelope(queued), { status: 202, statusText: 'Accepted' });
    vi.advanceTimersByTime(3000);
    http.expectOne(DETAIL).flush(envelope({ ...queued, status: 'Processing', startedAtUtc: DATE }));
    vi.advanceTimersByTime(3000);
    http.expectOne(DETAIL).flush(envelope(ready));
    expect(html(fixture)).toContain('Reviewed CV evidence supports SQL.');
    expect(html(fixture)).toContain('How would you apply SQL?');
    expect(html(fixture)).toContain('Authorized humans make all recruitment decisions');
    vi.advanceTimersByTime(60_000);
    http.expectNone(DETAIL);
    http.expectNone(`${BASE}/stage-transitions`);
  });
  it('resumes polling queued history and displays a failed terminal run', () => {
    vi.useFakeTimers();
    const fixture = create();
    load({ history: [queued] });
    vi.advanceTimersByTime(3000);
    http.expectOne(DETAIL).flush(
      envelope({
        ...queued,
        status: 'Failed',
        completedAtUtc: DATE,
        failureCode: 'invalid_ai_output',
      }),
    );
    expect(html(fixture)).toContain('No verified result is available');
    expect(fixture.componentInstance.polling()).toBe(false);
  });
  it('bounds polling and keeps the active run from being queued again', () => {
    vi.useFakeTimers();
    const fixture = create();
    load({ history: [queued] });
    for (let index = 0; index < 19; index++) {
      vi.advanceTimersByTime(3000);
      http.expectOne(DETAIL).flush(envelope(queued));
    }
    vi.advanceTimersByTime(3000);
    http.expectNone(DETAIL);
    expect(html(fixture)).toContain('Automatic status checks stopped');
    expect(fixture.componentInstance.canStart()).toBe(false);
  });
  it('labels stale results and shows metadata when authorization suppresses content', () => {
    const fixture = create();
    const stale = { ...readyMetadata, isStale: true, staleReasons: ['ai_consent_revoked'] };
    load({
      history: [stale],
      input: { ...prepared, canStartAnalysis: false, authorizationCode: 'ai_consent_revoked' },
    });
    http.expectOne(DETAIL).flush(envelope(stale));
    const page = html(fixture);
    expect(page).toContain('Stale · historical only');
    expect(page).toContain('withdrew AI consent');
    expect(page).toContain('Analysis output is unavailable');
    expect(page).not.toContain('Reviewed CV evidence supports SQL');
  });
  it.each([0, 409, 429, 503])(
    'reconciles a failed or uncertain POST with status %i without automatic retry',
    (status) => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const fixture = create();
      load();
      const component = fixture.componentInstance;
      component.requestAnalysis();
      const pending = http.expectOne(HISTORY);
      if (status === 0) pending.error(new ProgressEvent('error'));
      else pending.flush({ code: 'ai_source_version_changed' }, { status, statusText: 'Error' });
      expect(html(fixture)).toContain('Refresh and check analysis history');
      component.requestAnalysis();
      http.expectNone({ method: 'POST', url: HISTORY });
      component.refresh();
      load();
      expect(html(fixture)).toContain('Analysis history refreshed');
      expect(component.canStart()).toBe(true);
    },
  );
  it('preserves the HR workspace after a mutation consent denial', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const fixture = create();
    load();
    fixture.componentInstance.requestAnalysis();
    http
      .expectOne(HISTORY)
      .flush({ code: 'ai_consent_revoked' }, { status: 403, statusText: 'Forbidden' });
    expect(html(fixture)).toContain('withdrew AI consent');
    expect(fixture.componentInstance.hasSession()).toBe(true);
    expect(fixture.componentInstance.currentInput()).toBeNull();
  });
  it('clears private state and cancels requests on session replacement', () => {
    vi.useFakeTimers();
    const fixture = create();
    load({ history: [queued] });
    vi.advanceTimersByTime(3000);
    const poll = http.expectOne(DETAIL);
    actor.set({ ...profile });
    fixture.detectChanges();
    TestBed.tick();
    expect(poll.cancelled).toBe(true);
    expect(fixture.componentInstance.history()).toBeNull();
    expect(fixture.componentInstance.input()).toBeNull();
  });
  it('cancels all requests when the application changes and rejects mismatched context', () => {
    const fixture = create();
    const previous = http.match(() => true);
    params.next(convertToParamMap({ applicationId: OTHER }));
    expect(previous.every((item) => item.cancelled)).toBe(true);
    const other = `/api/v1/applications/${OTHER}`;
    http.expectOne(other).flush(application);
    http.expectOne(CONFIG).flush(envelope(config));
    http.expectOne(`${other}/ai-input`).flush(envelope(prepared));
    http.expectOne(`${other}/analyses`).flush(envelope([]));
    expect(fixture.componentInstance.context()).toBeNull();
    expect(fixture.componentInstance.canStart()).toBe(false);
  });
});

describe('AI analysis routing', () => {
  const actor = signal<UserProfile | null>(null);
  beforeEach(() => {
    actor.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: NotificationApiService,
          useValue: {
            getNotifications: () => notificationOf({
              items: [],
              page: 1,
              pageSize: 1,
              totalCount: 0,
              unreadCount: 0,
            }),
          },
        },
        { provide: RouteReuseStrategy, useClass: VacancyRouteReuseStrategy },
        {
          provide: AuthService,
          useValue: { profile: actor, isAuthenticated: () => actor() !== null },
        },
      ],
    });
  });
  afterEach(() => TestBed.inject(HttpTestingController).verify());
  it.each(['Candidate', 'Employee', 'CEO'] as const)(
    'denies %s access to the workspace',
    async (role) => {
      actor.set({ ...profile, role });
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(ROUTE);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
    },
  );
  it('loads the lazy route, links to the three HR workspaces and discards old requests on parameter navigation', async () => {
    actor.set(profile);
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(ROUTE);
    const http = TestBed.inject(HttpTestingController);
    const old = http.match(() => true);
    expect(old).toHaveLength(4);
    expect(
      harness.routeNativeElement?.querySelector('app-ai-analysis-workspace h1')?.textContent,
    ).toBe('AI analysis');
    for (const suffix of ['', '/cv-review', '/matching']) {
      expect(
        harness.routeNativeElement?.querySelector(
          `a[href="/workspace/recruitment/applications/${APP}${suffix}"]`,
        ),
      ).toBeTruthy();
    }
    await harness.navigateByUrl(`/workspace/recruitment/applications/${OTHER}/ai-analysis`);
    expect(old.every((item) => item.cancelled)).toBe(true);
    const requests = http.match(() => true);
    expect(requests).toHaveLength(4);
    expect(
      requests.some((item) => item.request.url === `/api/v1/applications/${OTHER}/ai-input`),
    ).toBe(true);
    requests.forEach((item) => item.flush(null, { status: 503, statusText: 'Unavailable' }));
  });
});
