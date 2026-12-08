import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { provideRouter, Router } from '@angular/router';

import { RouterTestingHarness } from '@angular/router/testing';

import { of } from 'rxjs';

import { routes } from '../../../app.routes';

import { AuthService } from '../../../core/auth/auth.service';

import { UserProfile } from '../../../core/auth/auth.models';

import { Careers } from './careers';
import { JobDetails } from './job-details';

import { PublicJobsService } from './public-jobs.service';

import { PublicJobDetails } from './public-jobs.models';

const job: PublicJobDetails = {
  jobId: '11111111-1111-4111-8111-111111111111',
  vacancyRevisionId: '22222222-2222-4222-8222-222222222222',
  title: 'Routing Test Engineer',
  departmentName: 'Engineering',
  employmentType: 'FullTime',
  location: 'Jaffna',
  workMode: 'Hybrid',
  openings: 1,
  closingDate: '2027-01-15',
  publishedAtUtc: '2026-12-01T10:00:00Z',
  description: 'Routing test fixture.',
  minimumExperienceYears: 0,
  requiredSkills: ['Angular'],
  preferredSkills: [],
};

describe('Public recruitment routing', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: {
            profile: signal<UserProfile | null>(null),
            isAuthenticated: signal(false),
          },
        },
        {
          provide: PublicJobsService,
          useValue: {
            list: () =>
              of({
                page: 1,
                pageSize: 20,
                totalCount: 1,
                items: [job],
              }),
            getDetails: () => of(job),
          },
        },
      ],
    });
  });

  it('allows anonymous access to careers', async () => {
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/careers', Careers);

    expect(TestBed.inject(Router).url).toBe('/careers');

    expect(harness.routeNativeElement?.textContent).toContain(job.title);
  });

  it('allows anonymous access to job details', async () => {
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl(`/careers/${job.jobId}`, JobDetails);

    expect(harness.routeNativeElement?.textContent).toContain(job.description);
  });

  it('keeps the existing workspace guard', () => {
    const workspace = routes.find((route) => route.path === 'workspace');

    expect(workspace).toBeDefined();

    expect(workspace?.canActivate?.length).toBeGreaterThan(0);
  });

  it('registers public routes before wildcard', () => {
    const wildcard = routes.findIndex((route) => route.path === '**');

    const careers = routes.findIndex((route) => route.path === 'careers');

    const details = routes.findIndex((route) => route.path === 'careers/:jobId');

    expect(wildcard).toBeGreaterThan(-1);
    expect(careers).toBeGreaterThan(-1);
    expect(details).toBeGreaterThan(-1);

    expect(careers).toBeLessThan(wildcard);
    expect(details).toBeLessThan(wildcard);
  });
});
