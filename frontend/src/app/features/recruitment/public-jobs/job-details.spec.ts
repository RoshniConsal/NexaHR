import { ComponentFixture, TestBed } from '@angular/core/testing';

import { signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';

import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';

import { BehaviorSubject, of, throwError } from 'rxjs';

import { vi } from 'vitest';

import { JobDetails } from './job-details';
import { PublicJobsService } from './public-jobs.service';
import { PublicJobDetails } from './public-jobs.models';

import { AuthService } from '../../../core/auth/auth.service';
import { UserProfile } from '../../../core/auth/auth.models';

const job: PublicJobDetails = {
  jobId: '11111111-1111-4111-8111-111111111111',
  vacancyRevisionId: '22222222-2222-4222-8222-222222222222',
  title: 'Software Engineer',
  departmentName: 'Engineering',
  employmentType: 'FullTime',
  location: 'Jaffna',
  workMode: 'Hybrid',
  openings: 2,
  closingDate: '2027-01-15',
  publishedAtUtc: '2026-12-01T10:00:00Z',
  description: 'Develop reliable applications.',
  minimumExperienceYears: 2,
  requiredSkills: ['Angular', 'TypeScript'],
  preferredSkills: ['C#'],
};

describe('JobDetails', () => {
  let fixture: ComponentFixture<JobDetails>;

  const getDetails = vi.fn();

  const profile = signal<UserProfile | null>(null);

  const params = new BehaviorSubject(convertToParamMap({ jobId: job.jobId }));

  beforeEach(async () => {
    getDetails.mockReset();
    getDetails.mockReturnValue(of(job));

    profile.set(null);

    params.next(convertToParamMap({ jobId: job.jobId }));

    await TestBed.configureTestingModule({
      imports: [JobDetails],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: params },
        },
        {
          provide: PublicJobsService,
          useValue: { getDetails },
        },
        {
          provide: AuthService,
          useValue: { profile },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(JobDetails);
  });

  it('loads details using the exact route job ID', () => {
    fixture.detectChanges();

    expect(getDetails).toHaveBeenCalledWith(job.jobId);

    expect(fixture.nativeElement.textContent).toContain(job.title);

    expect(fixture.nativeElement.textContent).toContain(job.description);

    expect(fixture.nativeElement.textContent).toContain('Angular');
  });

  it('shows the public sign-in entry', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Sign in to apply');
  });

  it('handles missing minimum experience', () => {
    getDetails.mockReturnValue(
      of({
        ...job,
        minimumExperienceYears: null,
      }),
    );

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Not specified');
  });

  it('shows unavailable state for a 404', () => {
    getDetails.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Job no longer available');
  });

  it('does not request an invalid job ID', () => {
    params.next(convertToParamMap({ jobId: 'invalid' }));

    fixture.detectChanges();

    expect(getDetails).not.toHaveBeenCalled();

    expect(fixture.nativeElement.textContent).toContain('Job no longer available');
  });

  it('recovers from a server error using retry', () => {
    getDetails.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Unable to load job details');

    getDetails.mockReturnValue(of(job));

    fixture.componentInstance.retry();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(job.title);
  });

  it('reloads when the route job ID changes', () => {
    fixture.detectChanges();

    const nextId = '33333333-3333-4333-8333-333333333333';

    getDetails.mockReturnValue(
      of({
        ...job,
        jobId: nextId,
        title: 'Another opportunity',
      }),
    );

    params.next(convertToParamMap({ jobId: nextId }));

    fixture.detectChanges();

    expect(getDetails).toHaveBeenLastCalledWith(nextId);

    expect(fixture.nativeElement.textContent).toContain('Another opportunity');
  });

  it('does not offer applications to CEO accounts', () => {
    profile.set({
      userId: 'test-user',
      fullName: 'Test CEO',
      email: 'ceo@example.test',
      phoneNumber: null,
      role: 'CEO',
      emailConfirmed: true,
      isActive: true,
    });

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Only Candidate accounts');

    expect(fixture.nativeElement.textContent).not.toContain('Sign in to apply');
  });

  it('preserves the exact backend closing date', () => {
    fixture.detectChanges();

    const closingDate = fixture.nativeElement.querySelector('time');

    expect(closingDate).not.toBeNull();

    expect(closingDate.getAttribute('datetime')).toBe('2027-01-15');

    expect(closingDate.textContent.trim()).toBe('15 Jan 2027');
  });
});
