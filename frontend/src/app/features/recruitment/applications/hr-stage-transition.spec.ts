import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { UserProfile } from '../../../core/auth/auth.models';
import { CvDocumentService } from '../cv-documents/cv-document.service';
import { ApplicationService } from './application.service';

import {
  ApplicationDetails,
  ApplicationStageChangeResponse,
  ApplicationTimelineResponse,
} from './application.models';

import { HrApplicationDetails } from './hr-application-details';

const HR = '11111111-1111-4111-8111-111111111111';
const APP = '22222222-2222-4222-8222-222222222222';
const EVENT = '77777777-7777-4777-8777-777777777777';

const VERSION = 'AAAAAAAAAAE=';
const NEW_VERSION = 'AAAAAAAAAAI=';

const PROFILE: UserProfile = {
  userId: HR,
  fullName: 'Verification HR',
  email: 'hr@example.test',
  phoneNumber: null,
  role: 'HRManager',
  emailConfirmed: true,
  isActive: true,
};

const RECORD: ApplicationDetails = {
  applicationId: APP,
  vacancyId: '33333333-3333-4333-8333-333333333333',
  vacancyRevisionId: '44444444-4444-4444-8444-444444444444',
  documentId: '55555555-5555-4555-8555-555555555555',
  candidateUserId: '66666666-6666-4666-8666-666666666666',
  candidateName: 'Synthetic Candidate',
  jobTitle: 'Software Developer',
  departmentName: 'Engineering',
  stage: 'Applied',
  appliedAtUtc: '2026-12-02T10:00:00Z',
  updatedAtUtc: null,
  rowVersion: VERSION,
  aiConsents: null,
  aiConsentPolicy: null,
};

const RESULT: ApplicationStageChangeResponse = {
  applicationId: APP,
  eventId: EVENT,
  previousStage: 'Applied',
  currentStage: 'UnderReview',
  atUtc: '2026-12-02T11:00:00Z',
  rowVersion: NEW_VERSION,
};

describe('HR controlled stage transitions', () => {
  let fixture: ComponentFixture<HrApplicationDetails>;
  let component: HrApplicationDetails;

  let profile: ReturnType<typeof signal<UserProfile | null>>;
  let authenticated: ReturnType<typeof signal<boolean>>;

  const getDetails = vi.fn();
  const getTimeline = vi.fn();
  const transitionStage = vi.fn();

  function setRecord(stage: string, rowVersion = VERSION): void {
    getDetails.mockReturnValue(of({ ...RECORD, stage, rowVersion }));

    const timeline: ApplicationTimelineResponse = {
      applicationId: APP,
      currentStage: stage,
      events: [],
    };

    getTimeline.mockReturnValue(of(timeline));
  }

  beforeEach(async () => {
    profile = signal<UserProfile | null>({ ...PROFILE });
    authenticated = signal(true);

    getDetails.mockReset();
    getTimeline.mockReset();
    transitionStage.mockReset().mockReturnValue(of(RESULT));

    setRecord('Applied');

    await TestBed.configureTestingModule({
      imports: [HrApplicationDetails],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ applicationId: APP })),
          },
        },
        {
          provide: AuthService,
          useValue: {
            profile,
            isAuthenticated: authenticated,
          },
        },
        {
          provide: ApplicationService,
          useValue: {
            getDetails,
            getTimeline,
            transitionStage,
          },
        },
        {
          provide: CvDocumentService,
          useValue: {
            getContent: vi.fn(),
          },
        },
      ],
    }).compileComponents();
  });

  function start(stage = 'Applied'): void {
    setRecord(stage);
    fixture = TestBed.createComponent(HrApplicationDetails);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function prepareReview(): void {
    component.selectTransition('UnderReview');
    component.transitionConfirmed.set(true);
  }

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  it('shows only UnderReview for Applied', () => {
    start();
    expect(component.allowedTargets()).toEqual(['UnderReview']);
  });

  it('blocks direct Applied to Shortlisted', () => {
    start();
    component.selectTransition('Shortlisted');
    expect(component.transitionTarget()).toBeNull();
  });

  it('blocks direct Applied to Rejected', () => {
    start();
    component.selectTransition('Rejected');
    expect(component.transitionTarget()).toBeNull();
  });

  it('requires explicit confirmation', () => {
    start();
    component.selectTransition('UnderReview');
    component.submitTransition();
    expect(transitionStage).not.toHaveBeenCalled();
  });

  it('shows confirmed review prerequisite', () => {
    start();
    component.selectTransition('UnderReview');
    expect(component.reviewRequired()).toBe(true);
  });

  it('submits exact application and row version', () => {
    start();
    prepareReview();

    component.transitionReason.set('  Human review  ');
    component.submitTransition();

    expect(transitionStage).toHaveBeenCalledWith(APP, {
      targetStage: 'UnderReview',
      reason: 'Human review',
      rowVersion: VERSION,
    });
  });

  it('refreshes details and timeline after success', () => {
    start();
    prepareReview();

    setRecord('UnderReview', NEW_VERSION);

    component.submitTransition();

    expect(getDetails).toHaveBeenCalledTimes(2);
    expect(getTimeline).toHaveBeenCalledTimes(2);
    expect(component.application()?.stage).toBe('UnderReview');
    expect(component.transitionTarget()).toBeNull();
    expect(component.transitionMessage()).toContain('successfully');
  });

  it('requires reason for rejection', () => {
    start('UnderReview');

    component.selectTransition('Rejected');
    component.transitionConfirmed.set(true);

    expect(component.reasonRequired()).toBe(true);
    expect(component.canSubmitTransition()).toBe(false);

    component.submitTransition();
    expect(transitionStage).not.toHaveBeenCalled();
  });

  it('permits confirmed rejection with valid reason', () => {
    start('Shortlisted');

    component.selectTransition('Rejected');
    component.transitionReason.set('Required criteria not met');
    component.transitionConfirmed.set(true);

    expect(component.canSubmitTransition()).toBe(true);
  });

  it('rejects embedded control characters', () => {
    start('UnderReview');

    component.selectTransition('Rejected');
    component.transitionReason.set('Invalid\nreason');
    component.transitionConfirmed.set(true);

    expect(component.canSubmitTransition()).toBe(false);
  });

  it.each(['OfferSent', 'OfferDeclined'])('requires conditional return reason from %s', (stage) => {
    start(stage);

    component.selectTransition('UnderReview');
    component.transitionConfirmed.set(true);

    expect(component.isOfferReturn()).toBe(true);
    expect(component.reasonRequired()).toBe(true);
    expect(component.canSubmitTransition()).toBe(false);
  });

  it.each(['Hired', 'Withdrawn', 'Rejected', 'Interview', 'OfferAccepted'])(
    'blocks direct changes from %s',
    (stage) => {
      start(stage);

      component.selectTransition('UnderReview');
      expect(component.allowedTargets()).toEqual([]);
      expect(component.transitionTarget()).toBeNull();
    },
  );

  it('blocks invalid row version', () => {
    start();

    setRecord('Applied', 'invalid');
    component.load();

    prepareReview();

    expect(component.transitionReady()).toBe(false);
    expect(component.canSubmitTransition()).toBe(false);
  });

  it('clears cancelled transition', () => {
    start();
    prepareReview();

    component.transitionReason.set('Draft reason');
    component.cancelTransition();

    expect(component.transitionTarget()).toBeNull();
    expect(component.transitionReason()).toBe('');
    expect(component.transitionConfirmed()).toBe(false);
    expect(transitionStage).not.toHaveBeenCalled();
  });

  it('prevents duplicate requests and navigation while saving', () => {
    const pending = new Subject<ApplicationStageChangeResponse>();

    transitionStage.mockReturnValue(pending);

    start();
    prepareReview();

    component.submitTransition();
    component.submitTransition();

    expect(transitionStage).toHaveBeenCalledTimes(1);
    expect(component.saving()).toBe(true);
    expect(component.canLeave()).toBe(false);
  });

  it('prevents refresh while saving', () => {
    transitionStage.mockReturnValue(new Subject<ApplicationStageChangeResponse>());

    start();
    prepareReview();

    component.submitTransition();
    component.load();

    expect(getDetails).toHaveBeenCalledTimes(1);
  });

  it('handles missing confirmed CV review', () => {
    transitionStage.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { code: 'confirmed_cv_review_required' },
          }),
      ),
    );

    start();
    prepareReview();
    component.submitTransition();

    expect(component.transitionError()).toContain('Confirm the latest CV review');
    expect(component.transitionConfirmed()).toBe(false);
    expect(component.application()?.stage).toBe('Applied');
  });

  it('handles concurrency conflict without retry', () => {
    transitionStage.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 409,
            error: { code: 'application_conflict' },
          }),
      ),
    );

    start();
    prepareReview();

    component.submitTransition();
    component.submitTransition();

    expect(component.reloadRequired()).toBe(true);
    expect(component.transitionReady()).toBe(false);
    expect(transitionStage).toHaveBeenCalledTimes(1);
  });

  it('requires refresh after uncertain network result', () => {
    transitionStage.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

    start();
    prepareReview();
    component.submitTransition();

    expect(component.reloadRequired()).toBe(true);
    expect(component.transitionMessage()).toBe('');
  });

  it('requires refresh after server failure', () => {
    transitionStage.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));

    start();
    prepareReview();
    component.submitTransition();

    expect(component.reloadRequired()).toBe(true);
    expect(component.saving()).toBe(false);
  });

  it('clears reload requirement after successful refresh', () => {
    start();

    component.reloadRequired.set(true);
    component.load();

    expect(component.reloadRequired()).toBe(false);
    expect(component.transitionReady()).toBe(true);
  });

  it.each([
    { applicationId: EVENT },
    { eventId: 'invalid' },
    { previousStage: 'Shortlisted' },
    { currentStage: 'Hired' },
    { rowVersion: VERSION },
    { rowVersion: 'invalid' },
    { atUtc: 'invalid' },
  ])('rejects inconsistent mutation response %j', (change) => {
    transitionStage.mockReturnValue(of({ ...RESULT, ...change }));

    start();
    prepareReview();
    component.submitTransition();

    expect(component.reloadRequired()).toBe(true);
    expect(component.transitionMessage()).toBe('');
    expect(component.application()?.stage).toBe('Applied');
  });

  it.each(['CEO', 'Candidate', 'Employee'] as const)('blocks mutation for %s', (role) => {
    profile.set({ ...PROFILE, role });

    start();
    prepareReview();
    component.submitTransition();

    expect(transitionStage).not.toHaveBeenCalled();
  });

  it('blocks mutation after logout', () => {
    start();
    prepareReview();

    authenticated.set(false);
    profile.set(null);

    component.submitTransition();

    expect(transitionStage).not.toHaveBeenCalled();
  });

  it('cancels pending request after logout', () => {
    const pending = new Subject<ApplicationStageChangeResponse>();

    transitionStage.mockReturnValue(pending);

    start();
    prepareReview();
    component.submitTransition();

    authenticated.set(false);
    profile.set(null);

    fixture.detectChanges();
    TestBed.tick();

    expect(pending.observed).toBe(false);
    expect(component.application()).toBeNull();
    expect(component.saving()).toBe(false);
    expect(component.transitionTarget()).toBeNull();
  });

  it('ignores result after identity changes', () => {
    const pending = new Subject<ApplicationStageChangeResponse>();

    transitionStage.mockReturnValue(pending);

    start();
    prepareReview();
    component.submitTransition();

    profile.set({ ...PROFILE, userId: EVENT });

    pending.next(RESULT);
    pending.complete();

    expect(component.transitionMessage()).toBe('');
  });

  it('protects unsubmitted transition on navigation', () => {
    start();
    prepareReview();

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

    expect(component.canLeave()).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('allows navigation after cancellation', () => {
    start();
    prepareReview();
    component.cancelTransition();

    expect(component.canLeave()).toBe(true);
  });

  it('cancels pending subscription on destroy', () => {
    const pending = new Subject<ApplicationStageChangeResponse>();

    transitionStage.mockReturnValue(pending);

    start();
    prepareReview();
    component.submitTransition();

    fixture.destroy();

    expect(pending.observed).toBe(false);
  });
});
