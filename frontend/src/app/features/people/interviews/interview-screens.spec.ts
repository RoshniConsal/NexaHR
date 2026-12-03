import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { PEOPLE_ROUTES } from '../people.routes';
import { InterviewList } from './interview-list';
import { InterviewDetailsResponse, InterviewScheduleItem } from './interview.models';

@Component({ template: 'Access denied' })
class AccessDenied {}

describe('Interview screens', () => {
  const listPath = '/workspace/people/interviews';
  const apiPath = '/api/v1/interviews';
  const interviewId = '22222222-2222-4222-8222-222222222222';
  const applicationId = '33333333-3333-4333-8333-333333333333';
  const vacancyId = '44444444-4444-4444-8444-444444444444';
  const detailPath = `${listPath}/${interviewId}`;
  const detailApi = `${apiPath}/${interviewId}`;
  const schedule: InterviewScheduleItem = {
    interviewId, applicationId, vacancyId, jobTitle: 'Test engineer',
    roundNumber: 2, label: 'Technical round', startsAtUtc: '2030-01-03T19:00:00Z',
    endsAtUtc: '2030-01-03T20:00:00Z', mode: 'Online', location: 'https://meeting.example.test/round',
    status: 'Scheduled',
  };
  const details: InterviewDetailsResponse = {
    schedule, createdAtUtc: '2030-01-01T00:00:00Z',
    completedAtUtc: null, cancelledAtUtc: null,
    hrDetails: {
      candidateUserId: '55555555-5555-4555-8555-555555555555', candidateName: 'Private candidate',
      interviewers: 'Private panel', currentFeedbackVersion: 1, criteria: [],
      currentFeedback: {
        feedbackId: '66666666-6666-4666-8666-666666666666', version: 1,
        recommendation: 'Proceed', summary: 'Private assessment', reviewerUserId: 'test-reviewer',
        createdAtUtc: '2030-01-04T20:00:00Z', ratings: [],
      },
      rowVersion: 'test-interview-version', applicationRowVersion: 'test-application-version',
    },
  };
  const profile = signal<UserProfile | null>(null);
  let http: HttpTestingController;

  function signIn(role: AppRole): void {
    profile.set({
      userId: 'test-user', fullName: 'Test User', email: 'test@example.test',
      phoneNumber: null, role, isActive: true, emailConfirmed: true,
    });
  }

  function expectList() {
    return http.expectOne((request) => request.method === 'GET' && request.url === apiPath);
  }

  function listResult(items: InterviewScheduleItem[] = [schedule], page = 1, pageSize = 20, totalCount = items.length) {
    return { success: true, code: 'Success', message: '', data: { items, page, pageSize, totalCount } };
  }

  function detailResult(data: InterviewDetailsResponse) {
    return { success: true, code: 'Success', message: '', data };
  }

  function button(harness: RouterTestingHarness, label: string): HTMLButtonElement {
    const control = Array.from(
      harness.routeNativeElement!.querySelectorAll('button'),
    ).find((element) => element.textContent?.trim() === label);
    if (!control) throw new Error(`Missing ${label} button`);
    return control;
  }

  beforeEach(() => {
    signIn('HRManager');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        provideRouter([
          { path: 'workspace/people', children: PEOPLE_ROUTES },
          { path: 'workspace/access-denied', component: AccessDenied },
        ]),
        { provide: AuthService, useValue: { profile, isAuthenticated: () => profile() !== null } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shows loading and then renders the returned schedule in Colombo time', async () => {
    const harness = await RouterTestingHarness.create(listPath);
    expect(harness.routeNativeElement?.textContent).toContain('Loading interviews');
    expectList().flush(listResult());
    harness.detectChanges();

    const text = harness.routeNativeElement?.textContent;
    for (const value of ['Test engineer', 'Round 2', 'Technical round', '4 Jan 2030', '00:30', '01:30', 'Online', 'Scheduled']) {
      expect(text).toContain(value);
    }
  });

  it('renders an empty state and refreshes the current page', async () => {
    const harness = await RouterTestingHarness.create(listPath);
    expectList().flush(listResult([]));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No interviews');
    button(harness, 'Refresh').click();
    expectList().flush(listResult([]));
  });

  it('shows a safe message for a failed envelope and retries', async () => {
    const harness = await RouterTestingHarness.create(listPath);
    expectList().flush({ success: false, code: 'Conflict', message: 'Internal fixture text', data: null });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('interview data changed');
    expect(harness.routeNativeElement?.textContent).not.toContain('Internal fixture text');
    button(harness, 'Try again').click();
    expectList().flush(listResult());
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(schedule.jobTitle);
  });

  it('uses recruitment IDs, applies Colombo filters on page one, paginates, and clears filters', async () => {
    const harness = await RouterTestingHarness.create();
    const list = await harness.navigateByUrl(
      `${listPath}?applicationId=${applicationId}&vacancyId=${vacancyId}&page=3`, InterviewList,
    );
    const initial = expectList();
    expect(initial.request.params.get('applicationId')).toBe(applicationId);
    expect(initial.request.params.get('vacancyId')).toBe(vacancyId);
    expect(initial.request.params.get('page')).toBe('3');
    initial.flush(listResult([], 3, 20, 50));
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('input[formcontrolname="applicationId"]')).toBeNull();
    list.form.setValue({
      status: 'Completed', fromLocal: '2030-01-04T00:30', toLocal: '2030-01-05T01:30', pageSize: 10,
    });
    button(harness, 'Apply filters').click();
    await harness.fixture.whenStable();
    const filtered = expectList();
    for (const [key, value] of Object.entries({
      applicationId, vacancyId, status: 'Completed', fromUtc: '2030-01-03T19:00:00.000Z',
      toUtc: '2030-01-04T20:00:00.000Z', page: '1', pageSize: '10',
    })) {
      expect(filtered.request.params.get(key)).toBe(value);
    }
    filtered.flush(listResult([schedule], 1, 10, 11));
    harness.detectChanges();
    button(harness, 'Next').click();
    await harness.fixture.whenStable();
    const next = expectList();
    expect(next.request.params.get('page')).toBe('2');
    expect(next.request.params.get('status')).toBe('Completed');
    next.flush(listResult([schedule], 2, 10, 11));
    harness.detectChanges();
    button(harness, 'Clear filters').click();
    await harness.fixture.whenStable();
    const cleared = expectList();
    expect(cleared.request.params.keys()).toEqual(['page', 'pageSize']);
    expect(cleared.request.params.get('page')).toBe('1');
    cleared.flush(listResult());
  });

  it('rejects invalid dates and ignores invalid recruitment IDs', async () => {
    const harness = await RouterTestingHarness.create();
    const list = await harness.navigateByUrl(`${listPath}?applicationId=invalid&vacancyId=invalid`, InterviewList);
    const initial = expectList();
    expect(initial.request.params.keys()).toEqual(['page', 'pageSize']);
    initial.flush(listResult());
    list.form.patchValue({ fromLocal: '2030-02-30T08:00' });
    list.applyFilters();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Enter valid dates');
    http.expectNone((req) => req.url === apiPath);
  });

  it('cancels superseded list requests on filter changes', async () => {
    const harness = await RouterTestingHarness.create(listPath);
    const first = expectList();
    await harness.navigateByUrl(`${listPath}?status=Cancelled`, InterviewList);
    const latest = expectList();
    expect(first.cancelled).toBe(true);
    expect(latest.request.params.get('status')).toBe('Cancelled');
    latest.flush(listResult([{ ...schedule, status: 'Cancelled' }]));
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('.status')?.textContent).toBe('Cancelled');
  });

  it('accepts valid high page numbers and rejects offsets beyond the backend limit', async () => {
    const harness = await RouterTestingHarness.create(listPath + '?page=30000000&pageSize=10');
    const valid = expectList();
    expect(valid.request.params.get('page')).toBe('30000000');
    valid.flush(listResult([], 30000000, 10, 0));

    await harness.navigateByUrl(listPath + '?page=30000000&pageSize=100');
    const invalid = expectList();
    expect(invalid.request.params.get('page')).toBe('1');
    expect(invalid.request.params.get('pageSize')).toBe('100');
    invalid.flush(listResult([], 1, 100, 0));
  });

  it('links to details and back with the active list filters and page', async () => {
    const search = `?applicationId=${applicationId}&status=Scheduled&page=2`;
    const harness = await RouterTestingHarness.create(listPath + search);
    expectList().flush(listResult([schedule], 2, 20, 21));
    harness.detectChanges();
    const link = harness.routeNativeElement!.querySelector<HTMLAnchorElement>('.interview-row a')!;
    expect(link.getAttribute('href')).toBe(detailPath + search);
    link.click();
    await harness.fixture.whenStable();
    http.expectOne(detailApi).flush(detailResult({ ...details, hrDetails: null }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Interview details');
    const back = harness.routeNativeElement!.querySelector<HTMLAnchorElement>('a.back')!;
    expect(back.getAttribute('href')).toBe(listPath + search);
    back.click();
    await harness.fixture.whenStable();
    const restored = expectList();
    expect(restored.request.params.get('page')).toBe('2');
    expect(restored.request.params.get('status')).toBe('Scheduled');
    restored.flush(listResult([schedule], 2, 20, 21));
  });

  it('renders authorized HR details, lifecycle times, and a safe HTTPS meeting link', async () => {
    const harness = await RouterTestingHarness.create(detailPath);
    expect(harness.routeNativeElement?.textContent).toContain('Loading interview details');
    http.expectOne(detailApi).flush(detailResult({
      ...details, completedAtUtc: '2030-01-04T20:00:00Z',
      schedule: { ...schedule, status: 'Completed' },
    }));
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    for (const value of ['Test engineer', '4 Jan 2030', '00:30', 'Created', 'Completed', '5 Jan 2030',
      'Private candidate', 'Private panel', 'Private assessment']) {
      expect(page.textContent).toContain(value);
    }
    const link = page.querySelector<HTMLAnchorElement>('a[target="_blank"]');
    expect(link?.href).toBe(schedule.location);
    expect(link?.rel).toBe('noopener noreferrer');
  });

  for (const role of ['Candidate', 'Employee'] as const) {
    it(`hides HR-only details from ${role} even if a response contains them`, async () => {
      signIn(role);
      const harness = await RouterTestingHarness.create(detailPath);
      http.expectOne(detailApi).flush(detailResult(details));
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).toContain(schedule.jobTitle);
      expect(harness.routeNativeElement?.querySelector('.private-details')).toBeNull();
    });
  }

  it('handles nullable HR fields and an unsafe online location', async () => {
    const harness = await RouterTestingHarness.create(detailPath);
    http.expectOne(detailApi).flush(detailResult({
      ...details, hrDetails: null, schedule: { ...schedule, location: 'https://user@meeting.example.test/' },
    }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Meeting link unavailable');
    expect(harness.routeNativeElement?.querySelector('a[target="_blank"], .private-details')).toBeNull();
  });

  for (const [status, statusText, message] of [
    [400, 'Bad Request', 'The request is invalid'],
    [403, 'Forbidden', 'You do not have access'],
    [404, 'Not Found', 'Interview not found'],
    [500, 'Server Error', 'Interview information could not be loaded'],
  ] as const) {
    it(`shows a safe HTTP ${status} details state`, async () => {
      const harness = await RouterTestingHarness.create(detailPath);
      http.expectOne(detailApi).flush({ message: 'Internal fixture text' }, { status, statusText });
      harness.detectChanges();
      expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain(message);
      expect(harness.routeNativeElement?.textContent).not.toContain('Internal fixture text');
    });
  }

  it('shows a network error and retries the detail request', async () => {
    const harness = await RouterTestingHarness.create(detailPath);
    http.expectOne(detailApi).error(new ProgressEvent('error'));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Unable to connect');
    button(harness, 'Try again').click();
    http.expectOne(detailApi).flush(detailResult({ ...details, hrDetails: null }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(schedule.jobTitle);
  });

  for (const path of [listPath, detailPath]) {
    it(`denies CEO access to ${path} before requesting data`, async () => {
      signIn('CEO');
      await RouterTestingHarness.create(path);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
      http.expectNone((req) => req.url.startsWith(apiPath));
    });
  }
});
