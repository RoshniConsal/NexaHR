import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  ActivatedRoute, convertToParamMap, NavigationCancel, NavigationEnd, provideRouter, Router,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { BehaviorSubject, filter, firstValueFrom, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { API_BASE_URL } from '../../../core/config/api.config';
import { WORKSPACE_ROUTES } from '../../../core/layout/workspace.routes';

import { ApplicationDetails, ApplicationTimelineResponse } from './application.models';

import { ApplicationService } from './application.service';
import { HrApplicationDetails } from './hr-application-details';

const HR_ID = '11111111-1111-4111-8111-111111111111';
const APP_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_ID = '99999999-9999-4999-8999-999999999999';

const application: ApplicationDetails = {
  applicationId: APP_ID,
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
  rowVersion: 'AAAAAAAAAAE=',
  aiConsents: null,
  aiConsentPolicy: null,
};

const timeline: ApplicationTimelineResponse = {
  applicationId: APP_ID,
  currentStage: 'Applied',
  events: [
    {
      eventId: '77777777-7777-4777-8777-777777777777',
      fromStage: null,
      toStage: 'Applied',
      atUtc: '2026-12-02T10:00:00Z',
      actorUserId: application.candidateUserId,
      actorRole: 'Candidate',
      reason: 'Synthetic verification event.',
    },
  ],
};

function profile(role: AppRole = 'HRManager'): UserProfile {
  return {
    userId: HR_ID,
    fullName: 'Verification User',
    email: 'verification@example.test',
    phoneNumber: null,
    role,
    emailConfirmed: true,
    isActive: true,
  };
}

const hiringActions = [
  { label: 'Schedule interview', suffix: 'interviews/schedule' },
  { label: 'Review offer issuance', suffix: 'offers/issue' },
];

function hiringLinks(root: HTMLElement): HTMLAnchorElement[] {
  return Array.from(root.querySelectorAll('a')).filter((link) =>
    hiringActions.some(({ label }) => link.textContent?.trim() === label),
  );
}

describe('HR application details', () => {
  let fixture: ComponentFixture<HrApplicationDetails>;
  let component: HrApplicationDetails;

  let currentProfile: ReturnType<typeof signal<UserProfile | null>>;

  let authenticated: ReturnType<typeof signal<boolean>>;

  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  let detailsRequests: Subject<ApplicationDetails>[];
  let timelineRequests: Subject<ApplicationTimelineResponse>[];

  const getDetails = vi.fn();
  const getTimeline = vi.fn();

  beforeEach(() => {
    currentProfile = signal<UserProfile | null>(profile());
    authenticated = signal(true);

    params = new BehaviorSubject(convertToParamMap({ applicationId: APP_ID }));

    detailsRequests = [];
    timelineRequests = [];

    getDetails.mockReset();
    getTimeline.mockReset();

    getDetails.mockImplementation(() => {
      const request = new Subject<ApplicationDetails>();
      detailsRequests.push(request);
      return request.asObservable();
    });

    getTimeline.mockImplementation(() => {
      const request = new Subject<ApplicationTimelineResponse>();

      timelineRequests.push(request);
      return request.asObservable();
    });

    TestBed.configureTestingModule({
      imports: [HrApplicationDetails],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: params.asObservable(),
          },
        },
        {
          provide: AuthService,
          useValue: {
            profile: currentProfile,
            isAuthenticated: authenticated,
          },
        },
        {
          provide: ApplicationService,
          useValue: {
            getDetails,
            getTimeline,
          },
        },
      ],
    });
  });

  function start(): void {
    fixture = TestBed.createComponent(HrApplicationDetails);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function deliver(details = application, history = timeline): void {
    const d = detailsRequests.at(-1)!;
    const t = timelineRequests.at(-1)!;

    d.next(details);
    d.complete();

    t.next(history);
    t.complete();

    fixture.detectChanges();
  }

  it('requests the exact application and timeline', () => {
    start();

    expect(getDetails).toHaveBeenCalledWith(APP_ID);
    expect(getTimeline).toHaveBeenCalledWith(APP_ID);
    expect(component.loading()).toBe(true);
    expect(hiringLinks(fixture.nativeElement)).toEqual([]);
  });

  it('renders verified candidate and vacancy details', () => {
    start();
    deliver();

    const text = fixture.nativeElement.textContent;

    expect(text).toContain('Synthetic Candidate');
    expect(text).toContain('Software Developer');
    expect(text).toContain('Engineering');
    expect(text).toContain(APP_ID);
    expect(text).toContain(application.documentId);
    expect(text).toContain(application.vacancyRevisionId);
  });

  it('renders HR-specific timeline information', () => {
    start();
    deliver();

    const text = fixture.nativeElement.textContent;

    expect(text).toContain('Actor role:');
    expect(text).toContain('Candidate');
    expect(text).toContain(application.candidateUserId);
    expect(text).toContain('Synthetic verification event.');
  });

  it('does not expose the concurrency token in the page', () => {
    start();
    deliver();

    expect(fixture.nativeElement.textContent).not.toContain(application.rowVersion);
  });

  it('waits for both API responses before displaying records', () => {
    start();

    detailsRequests[0].next(application);
    detailsRequests[0].complete();

    expect(component.application()).toBeNull();
    expect(component.loading()).toBe(true);
    expect(hiringLinks(fixture.nativeElement)).toEqual([]);
  });

  it('rejects a mismatched application ID', () => {
    start();

    deliver({
      ...application,
      applicationId: OTHER_ID,
    });

    expect(component.application()).toBeNull();
    expect(component.error()).toContain('could not be verified');
    expect(hiringLinks(fixture.nativeElement)).toEqual([]);
  });

  it('rejects a mismatched timeline ID', () => {
    start();

    deliver(application, {
      ...timeline,
      applicationId: OTHER_ID,
    });

    expect(component.application()).toBeNull();
    expect(component.timeline()).toBeNull();
  });

  it('rejects inconsistent application and timeline stages', () => {
    start();

    deliver(application, {
      ...timeline,
      currentStage: 'Withdrawn',
    });

    expect(component.application()).toBeNull();
    expect(component.error()).toContain('could not be verified');
    expect(hiringLinks(fixture.nativeElement)).toEqual([]);
  });

  it.each(['candidateUserId', 'documentId', 'vacancyId', 'vacancyRevisionId'] as const)(
    'rejects an invalid %s',
    (field) => {
      start();

      deliver({
        ...application,
        [field]: 'invalid',
      });

      expect(component.application()).toBeNull();
      expect(component.error()).toContain('could not be verified');
      expect(hiringLinks(fixture.nativeElement)).toEqual([]);
    },
  );

  it('rejects malformed route IDs without requesting records', () => {
    params.next(convertToParamMap({ applicationId: 'invalid' }));

    start();

    expect(getDetails).not.toHaveBeenCalled();
    expect(getTimeline).not.toHaveBeenCalled();
    expect(component.error()).toContain('not found');
  });

  it.each([403, 404])('handles HTTP %s without exposing records', (status) => {
    start();

    detailsRequests[0].error(new HttpErrorResponse({ status }));

    expect(component.application()).toBeNull();
    expect(component.timeline()).toBeNull();
    expect(component.loading()).toBe(false);
    expect(component.error()).toContain('access is unavailable');
  });

  it('clears partial data when the timeline request fails', () => {
    start();

    detailsRequests[0].next(application);
    detailsRequests[0].complete();

    timelineRequests[0].error(new HttpErrorResponse({ status: 503 }));

    expect(component.application()).toBeNull();
    expect(component.timeline()).toBeNull();
    expect(component.error()).toContain('Unable');
  });

  it('supports retry after a failed request', () => {
    start();

    detailsRequests[0].error(new HttpErrorResponse({ status: 503 }));

    component.load();
    deliver();

    expect(getDetails).toHaveBeenCalledTimes(2);
    expect(component.application()).toEqual(application);
    expect(component.error()).toBe('');
  });

  it('cancels pending requests when the application changes', () => {
    start();

    const firstDetails = detailsRequests[0];
    const firstTimeline = timelineRequests[0];

    params.next(convertToParamMap({ applicationId: OTHER_ID }));

    expect(firstDetails.observed).toBe(false);
    expect(firstTimeline.observed).toBe(false);

    expect(getDetails).toHaveBeenLastCalledWith(OTHER_ID);
    expect(getTimeline).toHaveBeenLastCalledWith(OTHER_ID);
  });

  it('clears the previous record when navigating to another application', () => {
    start();
    deliver();

    params.next(convertToParamMap({ applicationId: OTHER_ID }));

    expect(component.application()).toBeNull();
    expect(component.timeline()).toBeNull();

    fixture.detectChanges();
    expect(hiringLinks(fixture.nativeElement)).toEqual([]);

    deliver({ ...application, applicationId: OTHER_ID }, { ...timeline, applicationId: OTHER_ID });

    expect(hiringLinks(fixture.nativeElement).map((link) => link.getAttribute('href'))).toEqual(
      hiringActions.map(({ suffix }) => `/workspace/people/applications/${OTHER_ID}/${suffix}`),
    );

    expect(component.application()?.applicationId).toBe(OTHER_ID);
  });

  it.each<AppRole>(['CEO', 'Candidate', 'Employee'])(
    'does not request private HR details for %s',
    (role) => {
      currentProfile.set(profile(role));
      start();

      expect(getDetails).not.toHaveBeenCalled();
      expect(getTimeline).not.toHaveBeenCalled();
      expect(component.hasSession()).toBe(false);
    },
  );

  it('blocks anonymous sessions', () => {
    authenticated.set(false);
    currentProfile.set(null);

    start();

    expect(getDetails).not.toHaveBeenCalled();
    expect(getTimeline).not.toHaveBeenCalled();
  });

  it('blocks inactive accounts', () => {
    currentProfile.set({
      ...profile(),
      isActive: false,
    });

    start();

    expect(getDetails).not.toHaveBeenCalled();
  });

  it('blocks unverified accounts', () => {
    currentProfile.set({
      ...profile(),
      emailConfirmed: false,
    });

    start();

    expect(getDetails).not.toHaveBeenCalled();
  });

  it('clears private records on logout', () => {
    start();
    deliver();

    authenticated.set(false);
    currentProfile.set(null);

    fixture.detectChanges();

    expect(component.application()).toBeNull();
    expect(component.timeline()).toBeNull();

    expect(fixture.nativeElement.textContent).not.toContain('Synthetic Candidate');
  });

  it('clears private records when the HR identity changes', () => {
    start();
    deliver();

    currentProfile.set({
      ...profile(),
      userId: OTHER_ID,
    });

    fixture.detectChanges();

    expect(component.application()).toBeNull();
    expect(component.timeline()).toBeNull();
  });

  it('cancels pending requests when the session ends', () => {
    start();

    authenticated.set(false);
    currentProfile.set(null);

    fixture.detectChanges();

    expect(detailsRequests[0].observed).toBe(false);
    expect(timelineRequests[0].observed).toBe(false);
  });

  it('cancels pending requests when destroyed', () => {
    start();

    fixture.destroy();

    expect(detailsRequests[0].observed).toBe(false);
    expect(timelineRequests[0].observed).toBe(false);
  });
});

describe('HR application hiring workflow navigation', () => {
  it.each(hiringActions)('opens $label only after confirming an unsaved transition', async ({
    label,
    suffix,
  }) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'workspace', children: WORKSPACE_ROUTES }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { profile: signal(profile()), isAuthenticated: signal(true) },
        },
      ],
    });

    const sourceUrl = `/workspace/recruitment/applications/${APP_ID}`;
    const destination = `/workspace/people/applications/${APP_ID}/${suffix}`;
    const applicationUrl = `${API_BASE_URL}/applications/${APP_ID}`;
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpTestingController);
    const harness = await RouterTestingHarness.create();
    const details = await harness.navigateByUrl(sourceUrl, HrApplicationDetails);
    http.expectOne({ method: 'GET', url: applicationUrl }).flush(application);
    http.expectOne({ method: 'GET', url: applicationUrl + '/timeline' }).flush(timeline);
    details.selectTransition('UnderReview');
    expect(details.transitionTarget()).toBe('UnderReview');
    harness.detectChanges();

    const link = hiringLinks(harness.routeNativeElement!).find(
      (anchor) => anchor.textContent?.trim() === label,
    )!;
    expect(link.getAttribute('href')).toBe(destination);

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    try {
      const cancelled = firstValueFrom(router.events.pipe(filter(
        (event) => event instanceof NavigationCancel,
      )));
      link.click();
      await cancelled;
      expect(router.url).toBe(sourceUrl);
      expect(confirm).toHaveBeenCalledWith('Discard the unsubmitted stage transition?');
      http.verify();

      confirm.mockReturnValue(true);
      const navigated = firstValueFrom(router.events.pipe(filter(
        (event) => event instanceof NavigationEnd,
      )));
      link.click();
      await navigated;
      harness.detectChanges();
      expect(router.url).toBe(destination);
      http.expectOne({ method: 'GET', url: applicationUrl }).flush(null, {
        status: 404,
        statusText: 'Not Found',
      });
      http.verify();
    } finally {
      confirm.mockRestore();
    }
  });
});
