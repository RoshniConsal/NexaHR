import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  convertToParamMap,
  provideRouter,
  Router,
  type Route,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { routes } from '../../../app.routes';
import { AuthService } from '../../../core/auth/auth.service';
import { AppRole, UserProfile } from '../../../core/auth/auth.models';

import { navigationForRole } from '../../../core/layout/workspace-navigation';

import { PublicJobsService } from '../public-jobs/public-jobs.service';
import { CvDocumentService } from '../cv-documents/cv-document.service';

import { VacancyRouteReuseStrategy } from '../vacancies/vacancy-route-reuse.strategy';

import { ApplicationService } from './application.service';
import { ApplicationCreate } from './application-create';
import { ApplicationDetails } from './application-details';

import { applicationNavigationGuard } from './application-navigation.guard';

import { applicationDetailsNavigationGuard } from './application-details-navigation.guard';

const ID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const REVISION = '33333333-3333-4333-8333-333333333333';

const ROOT = '/workspace/recruitment';
const LIST = `${ROOT}/my-applications`;
const DETAILS = `${LIST}/${ID}`;
const APPLY = `${ROOT}/apply/${ID}`;
const DENIED = '/workspace/access-denied';

const DATE = '2026-12-02T12:00:00Z';

const record = {
  applicationId: ID,
  vacancyId: OTHER,
  vacancyRevisionId: REVISION,
  documentId: OTHER,
  jobTitle: 'Verification Developer',
  departmentName: 'Engineering',
  stage: 'Applied',
  appliedAtUtc: DATE,
  updatedAtUtc: null,
  candidateUserId: null,
  candidateName: null,
  rowVersion: 'AAAAAAAAAAE=',
  aiConsents: [],
  aiConsentPolicy: null,
};

const job = {
  jobId: ID,
  vacancyRevisionId: REVISION,
  title: 'Verification Developer',
  departmentName: 'Engineering',
  employmentType: 'FullTime',
  location: 'Jaffna',
  workMode: 'Hybrid',
  openings: 2,
  closingDate: '2027-01-31',
  publishedAtUtc: DATE,
  description: 'Synthetic verification vacancy.',
  minimumExperienceYears: 0,
  requiredSkills: ['C#'],
  preferredSkills: ['Angular'],
};

const emptyList = {
  items: [],
  page: 1,
  pageSize: 20,
  totalCount: 0,
};

describe('Candidate application routing and isolation', () => {
  const profile = signal<UserProfile | null>(null);
  const authenticated = signal(false);

  const applications = {
    list: vi.fn(),
    submit: vi.fn(),
    getDetails: vi.fn(),
    getTimeline: vi.fn(),
    withdraw: vi.fn(),
    updateAiConsent: vi.fn(),
  };

  const jobs = {
    getDetails: vi.fn(),
  };

  const cvs = {
    list: vi.fn(),
  };

  function signIn(role: AppRole): void {
    profile.set({
      userId: 'application-routing-test',
      fullName: 'Verification User',
      email: 'verification@example.test',
      phoneNumber: '+94771234567',
      role,
      emailConfirmed: true,
      isActive: true,
    });

    authenticated.set(true);
  }

  function expectNoApplicationRequests(): void {
    expect(applications.list).not.toHaveBeenCalled();
    expect(applications.getDetails).not.toHaveBeenCalled();
    expect(applications.getTimeline).not.toHaveBeenCalled();
    expect(applications.submit).not.toHaveBeenCalled();
    expect(applications.withdraw).not.toHaveBeenCalled();
    expect(applications.updateAiConsent).not.toHaveBeenCalled();
    expect(jobs.getDetails).not.toHaveBeenCalled();
    expect(cvs.list).not.toHaveBeenCalled();
  }

  beforeEach(() => {
    profile.set(null);
    authenticated.set(false);

    vi.resetAllMocks();

    applications.list.mockReturnValue(of(emptyList));
    applications.getDetails.mockReturnValue(of(record));

    applications.getTimeline.mockReturnValue(
      of({
        applicationId: ID,
        currentStage: 'Applied',
        events: [],
      }),
    );

    jobs.getDetails.mockReturnValue(of(job));
    cvs.list.mockReturnValue(of(emptyList));

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: {
            profile,
            isAuthenticated: authenticated,
            logout: () => {
              profile.set(null);
              authenticated.set(false);
              return of(undefined);
            },
          },
        },
        {
          provide: ApplicationService,
          useValue: applications,
        },
        {
          provide: PublicJobsService,
          useValue: jobs,
        },
        {
          provide: CvDocumentService,
          useValue: cvs,
        },
      ],
    });
  });

  it('allows Candidate access to My Applications', async () => {
    signIn('Candidate');

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(LIST);

    expect(TestBed.inject(Router).url).toBe(LIST);
    expect(applications.list).toHaveBeenCalled();
  });

  it('allows Candidate access to application details', async () => {
    signIn('Candidate');

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(DETAILS);

    expect(TestBed.inject(Router).url).toBe(DETAILS);
    expect(applications.getDetails).toHaveBeenCalledWith(ID);
    expect(applications.getTimeline).toHaveBeenCalledWith(ID);
  });

  it('allows Candidate access to the application form', async () => {
    signIn('Candidate');

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(APPLY);

    expect(TestBed.inject(Router).url).toBe(APPLY);
    expect(jobs.getDetails).toHaveBeenCalledWith(ID);
    expect(cvs.list).toHaveBeenCalled();
    expect(applications.submit).not.toHaveBeenCalled();
  });

  for (const path of [LIST, DETAILS, APPLY]) {
    it(`blocks anonymous access to ${path}`, async () => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(path);

      expect(TestBed.inject(Router).url).toBe('/login');
      expectNoApplicationRequests();
    });

    for (const role of ['HRManager', 'CEO', 'Employee'] as const) {
      it(`blocks ${role} from ${path}`, async () => {
        signIn(role);

        const harness = await RouterTestingHarness.create();
        await harness.navigateByUrl(path);

        expect(TestBed.inject(Router).url).toBe(DENIED);
        expectNoApplicationRequests();
      });
    }
  }

  it('shows My Applications in Candidate navigation', () => {
    expect(navigationForRole('Candidate').some((item) => item.path === LIST)).toBe(true);
  });

  for (const role of ['HRManager', 'CEO', 'Employee'] as const) {
    it(`hides Candidate application navigation from ${role}`, () => {
      expect(navigationForRole(role).some((item) => item.path === LIST)).toBe(false);
    });
  }

  for (const path of [LIST, DETAILS, APPLY]) {
    it(`blocks inactive Candidate access to ${path}`, async () => {
      signIn('Candidate');

      profile.update((value) => ({
        ...value!,
        isActive: false,
      }));

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(path);

      expect(TestBed.inject(Router).url).toBe('/login');
      expectNoApplicationRequests();
    });

    it(`blocks unverified Candidate access to ${path}`, async () => {
      signIn('Candidate');

      profile.update((value) => ({
        ...value!,
        emailConfirmed: false,
      }));

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(path);

      expect(TestBed.inject(Router).url).toBe('/login');
      expectNoApplicationRequests();
    });
  }

  it('blocks ordinary navigation during submission', async () => {
    signIn('Candidate');

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(APPLY);

    const workspace = harness.routeDebugElement;
    expect(workspace).toBeTruthy();

    // Exercise the actual registered component guard.
    const guardResult = applicationNavigationGuard(
      { canLeave: () => false } as ApplicationCreate,
      {} as Parameters<typeof applicationNavigationGuard>[1],
      {} as Parameters<typeof applicationNavigationGuard>[2],
      {} as Parameters<typeof applicationNavigationGuard>[3],
    );

    expect(guardResult).toBe(false);
  });

  it('delegates details navigation protection', () => {
    const canLeave = vi.fn().mockReturnValue(false);

    const result = applicationDetailsNavigationGuard(
      { canLeave } as unknown as ApplicationDetails,
      {} as Parameters<typeof applicationDetailsNavigationGuard>[1],
      {} as Parameters<typeof applicationDetailsNavigationGuard>[2],
      {} as Parameters<typeof applicationDetailsNavigationGuard>[3],
    );

    expect(result).toBe(false);
    expect(canLeave).toHaveBeenCalledTimes(1);
  });

  it('allows navigation when submission guard permits it', () => {
    const canLeave = vi.fn().mockReturnValue(true);

    const result = applicationNavigationGuard(
      { canLeave } as unknown as ApplicationCreate,
      {} as Parameters<typeof applicationNavigationGuard>[1],
      {} as Parameters<typeof applicationNavigationGuard>[2],
      {} as Parameters<typeof applicationNavigationGuard>[3],
    );

    expect(result).toBe(true);
  });

  it('cancels pending private details when leaving the route', async () => {
    signIn('Candidate');

    const pending = new Subject<typeof record>();

    applications.getDetails.mockReturnValue(pending);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(DETAILS);

    expect(pending.observed).toBe(true);

    await harness.navigateByUrl(LIST);

    expect(pending.observed).toBe(false);
    expect(TestBed.inject(Router).url).toBe(LIST);
  });

  it('cancels pending details after logout', async () => {
    signIn('Candidate');

    const pending = new Subject<typeof record>();

    applications.getDetails.mockReturnValue(pending);

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(DETAILS);

    expect(pending.observed).toBe(true);

    authenticated.set(false);
    profile.set(null);

    harness.detectChanges();
    TestBed.tick();

    expect(pending.observed).toBe(false);
  });
});

describe('Application route reuse protection', () => {
  const strategy = new VacancyRouteReuseStrategy();

  function snapshot(routeConfig: Route, params: Record<string, string>): ActivatedRouteSnapshot {
    return {
      routeConfig,
      paramMap: convertToParamMap(params),
    } as ActivatedRouteSnapshot;
  }

  for (const [path, key] of [
    ['apply/:jobId', 'jobId'],
    ['my-applications/:applicationId', 'applicationId'],
  ]) {
    it(`reuses the same identifier for ${path}`, () => {
      const route = { path };

      expect(
        strategy.shouldReuseRoute(snapshot(route, { [key]: ID }), snapshot(route, { [key]: ID })),
      ).toBe(true);
    });

    it(`does not reuse a different identifier for ${path}`, () => {
      const route = { path };

      expect(
        strategy.shouldReuseRoute(
          snapshot(route, { [key]: OTHER }),
          snapshot(route, { [key]: ID }),
        ),
      ).toBe(false);
    });
  }
});
