import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { ApplicationService } from './application.service';
import { MyApplications } from './my-applications';
import { ApplicationDetails } from './application-details';

import { applicationStageLabel, applicationStageTone } from './application-stages';

const ID = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const POLICY = '44444444-4444-4444-8444-444444444444';
const EVENT = '55555555-5555-4555-8555-555555555555';

const ROW = 'AAAAAAAAAAE=';
const NEXT_ROW = 'AAAAAAAAAAI=';
const DATE = '2026-12-02T12:00:00Z';

const candidate = {
  userId: USER,
  fullName: 'Verification Candidate',
  email: 'candidate@example.test',
  phoneNumber: '+94771234567',
  role: 'Candidate',
  emailConfirmed: true,
  isActive: true,
};

const policy = {
  isConfigured: true,
  canGrant: true,
  canRevoke: false,
  realDataProcessingEnabled: false,
  processingPolicyId: POLICY,
  policyVersion: 1,
  provider: 'Verification provider',
  textVersion: 'verification-v1',
  consentText: 'Synthetic provider-specific consent text.',
  granted: false,
  latestConsentId: null,
  latestConsentAtUtc: null,
};

const record = {
  applicationId: ID,
  vacancyId: OTHER,
  vacancyRevisionId: OTHER,
  documentId: OTHER,
  jobTitle: 'Verification Developer',
  departmentName: 'Engineering',
  stage: 'Applied',
  appliedAtUtc: DATE,
  updatedAtUtc: null,
  candidateUserId: null,
  candidateName: null,
  rowVersion: ROW,
  aiConsents: [],
  aiConsentPolicy: policy,
};

function timeline(stage = 'Applied') {
  return {
    applicationId: ID,
    currentStage: stage,
    events: [
      {
        eventId: EVENT,
        fromStage: null,
        toStage: stage,
        atUtc: DATE,
        actorUserId: OTHER,
        actorRole: 'HRManager',
        reason: 'PRIVATE-HR-REASON',
      },
    ],
  };
}

function listResponse(items = [record]) {
  return {
    items,
    page: 1,
    pageSize: 20,
    totalCount: items.length,
  };
}

const withdrawalResponse = {
  applicationId: ID,
  eventId: EVENT,
  previousStage: 'Applied',
  currentStage: 'Withdrawn',
  atUtc: DATE,
  rowVersion: NEXT_ROW,
};

function consentResponse(granted: boolean) {
  return {
    applicationId: ID,
    stage: 'Applied',
    rowVersion: NEXT_ROW,
    changed: true,
    consent: {
      consentId: EVENT,
      provider: policy.provider,
      processingPolicyId: POLICY,
      textVersion: policy.textVersion,
      granted,
      atUtc: DATE,
    },
  };
}

describe('Candidate application tracking', () => {
  const profile = signal<typeof candidate | null>(candidate);
  const authenticated = signal(true);

  const api = {
    list: vi.fn(),
    getDetails: vi.fn(),
    getTimeline: vi.fn(),
    withdraw: vi.fn(),
    updateAiConsent: vi.fn(),
  };

  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  beforeEach(async () => {
    vi.resetAllMocks();

    profile.set({ ...candidate });
    authenticated.set(true);

    params = new BehaviorSubject(convertToParamMap({ applicationId: ID }));

    api.list.mockReturnValue(of(listResponse()));
    api.getDetails.mockReturnValue(of(record));
    api.getTimeline.mockReturnValue(of(timeline()));
    api.withdraw.mockReturnValue(of(withdrawalResponse));
    api.updateAiConsent.mockReturnValue(of(consentResponse(true)));

    await TestBed.configureTestingModule({
      imports: [MyApplications, ApplicationDetails],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            profile,
            isAuthenticated: authenticated,
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: params },
        },
        {
          provide: ApplicationService,
          useValue: api,
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function startList(): ComponentFixture<MyApplications> {
    const fixture = TestBed.createComponent(MyApplications);
    fixture.detectChanges();
    return fixture;
  }

  function startDetails(): ComponentFixture<ApplicationDetails> {
    const fixture = TestBed.createComponent(ApplicationDetails);
    fixture.detectChanges();
    return fixture;
  }

  function prepareWithdrawal(component: ApplicationDetails): void {
    component.openWithdrawal();
    component.withdrawalReason.set('Synthetic verification reason');
    component.withdrawalConfirmed.set(true);
  }

  it('loads own applications with default pagination', () => {
    const fixture = startList();

    expect(api.list).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
      search: '',
      stage: '',
    });

    expect(fixture.componentInstance.items().length).toBe(1);
  });

  it('renders the actual returned job title', () => {
    const fixture = startList();

    expect(fixture.nativeElement.textContent).toContain('Verification Developer');
  });

  it('supports server-side search and stage filters', () => {
    const component = startList().componentInstance;

    component.search.set(' Developer ');
    component.stage.set('Applied');
    component.load();

    expect(api.list).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      search: 'Developer',
      stage: 'Applied',
    });
  });

  it('clears search filters', () => {
    const component = startList().componentInstance;

    component.search.set('Developer');
    component.stage.set('Applied');
    component.clearFilters();

    expect(component.search()).toBe('');
    expect(component.stage()).toBe('');
  });

  it('requests the exact selected page', () => {
    const component = startList().componentInstance;

    component.load(2);

    expect(api.list).toHaveBeenLastCalledWith({
      page: 2,
      pageSize: 20,
      search: '',
      stage: '',
    });
  });

  it('renders the empty applications state', () => {
    api.list.mockReturnValue(of(listResponse([])));

    const fixture = startList();

    expect(fixture.nativeElement.textContent).toContain('No applications found');
  });

  it('handles application list errors', () => {
    api.list.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));

    const component = startList().componentInstance;

    expect(component.error()).toContain('Unable to load');
    expect(component.items()).toEqual([]);
  });

  it('clears application list on session loss', () => {
    const fixture = startList();

    authenticated.set(false);
    profile.set(null);
    fixture.detectChanges();

    expect(fixture.componentInstance.items()).toEqual([]);
  });

  it('does not load Candidate records for an HR account', () => {
    profile.set({ ...candidate, role: 'HRManager' });

    startList();

    expect(api.list).not.toHaveBeenCalled();
  });

  it('loads details and timeline by exact application ID', () => {
    const component = startDetails().componentInstance;

    expect(api.getDetails).toHaveBeenCalledWith(ID);
    expect(api.getTimeline).toHaveBeenCalledWith(ID);
    expect(component.record()?.applicationId).toBe(ID);
  });

  it('does not display private HR timeline reasons or identity', () => {
    const fixture = startDetails();

    const text = fixture.nativeElement.textContent;

    expect(text).not.toContain('PRIVATE-HR-REASON');
    expect(text).not.toContain('HRManager');
  });

  it('blocks invalid application route IDs', () => {
    params.next(convertToParamMap({ applicationId: 'invalid' }));

    const component = startDetails().componentInstance;

    expect(api.getDetails).not.toHaveBeenCalled();
    expect(component.error()).toContain('Invalid application');
  });

  it('rejects mismatched application details', () => {
    api.getDetails.mockReturnValue(
      of({
        ...record,
        applicationId: OTHER,
      }),
    );

    const component = startDetails().componentInstance;

    expect(component.record()).toBeNull();
    expect(component.canWithdraw()).toBe(false);
  });

  it('rejects mismatched timeline identity', () => {
    api.getTimeline.mockReturnValue(
      of({
        ...timeline(),
        applicationId: OTHER,
      }),
    );

    const component = startDetails().componentInstance;

    expect(component.record()).toBeNull();
  });

  it('rejects inconsistent application stages', () => {
    api.getTimeline.mockReturnValue(of(timeline('UnderReview')));

    const component = startDetails().componentInstance;

    expect(component.record()).toBeNull();
    expect(component.canWithdraw()).toBe(false);
  });

  for (const status of [403, 404]) {
    it(`handles inaccessible application ${status}`, () => {
      api.getDetails.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

      const component = startDetails().componentInstance;

      expect(component.record()).toBeNull();
      expect(component.error()).toContain('unavailable');
    });
  }

  for (const stage of [
    'Applied',
    'UnderReview',
    'Shortlisted',
    'Interview',
    'OfferSent',
    'OfferAccepted',
  ]) {
    it(`allows withdrawal eligibility for ${stage}`, () => {
      api.getDetails.mockReturnValue(of({ ...record, stage }));
      api.getTimeline.mockReturnValue(of(timeline(stage)));

      const component = startDetails().componentInstance;

      expect(component.canWithdraw()).toBe(true);
    });
  }

  for (const stage of ['Hired', 'Rejected', 'Withdrawn', 'OfferDeclined', 'UnknownStage']) {
    it(`blocks withdrawal eligibility for ${stage}`, () => {
      api.getDetails.mockReturnValue(of({ ...record, stage }));
      api.getTimeline.mockReturnValue(of(timeline(stage)));

      const component = startDetails().componentInstance;

      expect(component.canWithdraw()).toBe(false);
    });
  }

  it('requires a valid concurrency token', () => {
    api.getDetails.mockReturnValue(
      of({
        ...record,
        rowVersion: 'invalid',
      }),
    );

    const component = startDetails().componentInstance;

    expect(component.canWithdraw()).toBe(false);
    expect(component.canChangeConsent(true)).toBe(false);
  });

  for (const reason of ['', '   ', 'x'.repeat(2001), 'invalid\nreason']) {
    it(`rejects invalid withdrawal reason of length ${reason.length}`, () => {
      const component = startDetails().componentInstance;

      prepareWithdrawal(component);
      component.withdrawalReason.set(reason);
      component.withdraw();

      expect(api.withdraw).not.toHaveBeenCalled();
    });
  }

  it('requires explicit withdrawal confirmation', () => {
    const component = startDetails().componentInstance;

    prepareWithdrawal(component);
    component.withdrawalConfirmed.set(false);
    component.withdraw();

    expect(api.withdraw).not.toHaveBeenCalled();
  });

  it('withdraws using exact application ID and row version', () => {
    const component = startDetails().componentInstance;

    prepareWithdrawal(component);
    component.withdraw();

    expect(api.withdraw).toHaveBeenCalledWith(ID, {
      reason: 'Synthetic verification reason',
      rowVersion: ROW,
    });

    expect(api.getDetails).toHaveBeenCalledTimes(2);
  });

  it('blocks concurrent withdrawal requests', () => {
    const response = new Subject<typeof withdrawalResponse>();

    api.withdraw.mockReturnValue(response);

    const component = startDetails().componentInstance;

    prepareWithdrawal(component);
    component.withdraw();
    component.withdraw();

    expect(api.withdraw).toHaveBeenCalledTimes(1);
    expect(component.saving()).toBe(true);
    expect(component.canLeave()).toBe(false);

    response.next(withdrawalResponse);
    response.complete();

    expect(component.saving()).toBe(false);
  });

  it('rejects mismatched withdrawal response', () => {
    api.withdraw.mockReturnValue(
      of({
        ...withdrawalResponse,
        applicationId: OTHER,
      }),
    );

    const component = startDetails().componentInstance;

    prepareWithdrawal(component);
    component.withdraw();

    expect(component.reloadRequired()).toBe(true);
    expect(component.mutationMessage()).toBe('');
  });

  for (const status of [0, 409, 500, 503]) {
    it(`requires refresh after withdrawal error ${status}`, () => {
      api.withdraw.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

      const component = startDetails().componentInstance;

      prepareWithdrawal(component);
      component.withdraw();
      component.withdraw();

      expect(component.reloadRequired()).toBe(true);
      expect(component.canWithdraw()).toBe(false);
      expect(api.withdraw).toHaveBeenCalledTimes(1);
    });
  }

  it('does not grant AI consent without confirmation', () => {
    const component = startDetails().componentInstance;

    component.changeConsent(true);

    expect(api.updateAiConsent).not.toHaveBeenCalled();
  });

  it('grants exact provider-specific consent', () => {
    const component = startDetails().componentInstance;

    component.consentConfirmed.set(true);
    component.changeConsent(true);

    expect(api.updateAiConsent).toHaveBeenCalledWith(ID, {
      provider: policy.provider,
      processingPolicyId: POLICY,
      textVersion: policy.textVersion,
      granted: true,
      rowVersion: ROW,
    });
  });

  it('blocks consent when policy is not configured', () => {
    api.getDetails.mockReturnValue(
      of({
        ...record,
        aiConsentPolicy: {
          ...policy,
          isConfigured: false,
        },
      }),
    );

    const component = startDetails().componentInstance;

    expect(component.canChangeConsent(true)).toBe(false);
    expect(component.canChangeConsent(false)).toBe(false);
  });

  it('blocks consent when policy is missing', () => {
    api.getDetails.mockReturnValue(
      of({
        ...record,
        aiConsentPolicy: null,
      }),
    );

    const component = startDetails().componentInstance;

    expect(component.canChangeConsent(true)).toBe(false);
  });

  it('requires the exact consent text before granting', () => {
    api.getDetails.mockReturnValue(
      of({
        ...record,
        aiConsentPolicy: {
          ...policy,
          consentText: null,
        },
      }),
    );

    const component = startDetails().componentInstance;

    expect(component.canChangeConsent(true)).toBe(false);
  });

  it('explains AI authorization without claiming processing is disabled', () => {
    const fixture = startDetails();

    const text = fixture.nativeElement.textContent;

    expect(text).toContain(
      'AI analysis may be requested by authorized HR personnel',
    );

    expect(text).toContain(
      'Recording consent does not itself start AI analysis.',
    );

    expect(text).not.toContain(
      'Production AI processing is not enabled',
    );
  });

  it('blocks competing consent changes during withdrawal', () => {
    const component = startDetails().componentInstance;

    component.openWithdrawal();

    expect(component.canChangeConsent(true)).toBe(false);
  });

  it('revokes existing provider consent after confirmation', () => {
    api.getDetails.mockReturnValue(
      of({
        ...record,
        aiConsentPolicy: {
          ...policy,
          granted: true,
          canGrant: false,
          canRevoke: true,
        },
      }),
    );

    api.updateAiConsent.mockReturnValue(of(consentResponse(false)));

    vi.spyOn(window, 'confirm').mockReturnValue(true);

    const component = startDetails().componentInstance;

    component.changeConsent(false);

    expect(api.updateAiConsent).toHaveBeenCalledWith(ID, {
      provider: policy.provider,
      processingPolicyId: POLICY,
      textVersion: policy.textVersion,
      granted: false,
      rowVersion: ROW,
    });
  });

  it('does not revoke consent when confirmation is cancelled', () => {
    api.getDetails.mockReturnValue(
      of({
        ...record,
        aiConsentPolicy: {
          ...policy,
          granted: true,
          canGrant: false,
          canRevoke: true,
        },
      }),
    );

    vi.spyOn(window, 'confirm').mockReturnValue(false);

    const component = startDetails().componentInstance;

    component.changeConsent(false);

    expect(api.updateAiConsent).not.toHaveBeenCalled();
  });

  it('rejects a mismatched AI consent response', () => {
    const response = consentResponse(true);

    api.updateAiConsent.mockReturnValue(
      of({
        ...response,
        consent: {
          ...response.consent,
          provider: 'Unexpected provider',
        },
      }),
    );

    const component = startDetails().componentInstance;

    component.consentConfirmed.set(true);
    component.changeConsent(true);

    expect(component.reloadRequired()).toBe(true);
    expect(component.mutationMessage()).toBe('');
  });

  it('blocks repeated consent mutation after a conflict', () => {
    api.updateAiConsent.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    const component = startDetails().componentInstance;

    component.consentConfirmed.set(true);
    component.changeConsent(true);
    component.changeConsent(true);

    expect(component.reloadRequired()).toBe(true);
    expect(api.updateAiConsent).toHaveBeenCalledTimes(1);
  });

  it('clears private details after session loss', () => {
    const fixture = startDetails();

    authenticated.set(false);
    profile.set(null);
    fixture.detectChanges();

    expect(fixture.componentInstance.record()).toBeNull();
    expect(fixture.componentInstance.timeline()).toBeNull();
    expect(fixture.componentInstance.canWithdraw()).toBe(false);
  });

  it('blocks mutations after account identity changes', () => {
    const fixture = startDetails();
    const component = fixture.componentInstance;

    prepareWithdrawal(component);

    profile.set({ ...candidate, userId: OTHER });
    fixture.detectChanges();

    component.withdraw();

    expect(api.withdraw).not.toHaveBeenCalled();
  });

  it('requires confirmation before discarding withdrawal input', () => {
    const component = startDetails().componentInstance;

    prepareWithdrawal(component);

    vi.spyOn(window, 'confirm').mockReturnValue(false);

    expect(component.canLeave()).toBe(false);
  });

  it('maps known and unknown application stages safely', () => {
    expect(applicationStageLabel('UnderReview')).toBe('Under review');
    expect(applicationStageLabel('Unknown')).toBe('Unknown status');
    expect(applicationStageTone('Hired')).toBe('positive');
    expect(applicationStageTone('Withdrawn')).toBe('closed');
  });
});
