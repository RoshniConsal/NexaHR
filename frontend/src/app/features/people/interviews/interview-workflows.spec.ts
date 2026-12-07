import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';

import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { PEOPLE_ROUTES } from '../people.routes';
import { InterviewDetails } from './interview-details';
import { InterviewScheduleForm } from './interview-schedule-form';
import { InterviewDetailsResponse } from './interview.models';

@Component({ template: 'Access denied' })
class Denied {}

describe('Interview scheduling workflows', () => {
  const applicationId = '33333333-3333-4333-8333-333333333333';
  const interviewId = '22222222-2222-4222-8222-222222222222';
  const vacancyId = '44444444-4444-4444-8444-444444444444';
  const listPath = '/workspace/people/interviews';
  const schedulePath = `/workspace/people/applications/${applicationId}/interviews/schedule`;
  const applicationApi = `/api/v1/applications/${applicationId}`;
  const scheduleApi = `${applicationApi}/interviews`;
  const interviewApi = `/api/v1/interviews/${interviewId}`;
  const profile = signal<UserProfile | null>(null);
  const application = {
    applicationId, rowVersion: 'application+/token=', stage: 'Interview', jobTitle: 'Test engineer',
    candidateName: 'Test Candidate', departmentName: 'Engineering',
  };
  const detail: InterviewDetailsResponse = {
    schedule: {
      interviewId, applicationId, vacancyId, jobTitle: application.jobTitle, roundNumber: 1,
      label: 'Original round', startsAtUtc: '2099-02-03T03:30:00Z', endsAtUtc: '2099-02-03T04:30:00Z',
      mode: 'Online', location: 'https://meet.example.test/original', status: 'Scheduled',
    },
    createdAtUtc: '2099-02-01T00:00:00Z', completedAtUtc: null, cancelledAtUtc: null,
    hrDetails: {
      candidateUserId: '55555555-5555-4555-8555-555555555555', candidateName: 'Test Candidate',
      interviewers: 'Original panel', currentFeedbackVersion: 0, criteria: [], currentFeedback: null,
      rowVersion: 'interview+/token=', applicationRowVersion: application.rowVersion,
    },
  };
  const inputs = {
    roundNumber: 2, label: 'Technical round', starts: '2099-02-04T09:00',
    ends: '2099-02-04T10:00', mode: 'Online', location: 'https://meet.example.test/new',
    interviewers: 'Interview panel',
  };
  let http: HttpTestingController;

  function signIn(role: AppRole): void {
    profile.set({
      role, userId: 'test-user', fullName: 'Test User', email: 'test@example.test',
      phoneNumber: null, emailConfirmed: true, isActive: true,
    });
  }

  function result(data: unknown) {
    return { success: true, code: 'Success', message: '', data };
  }

  function editor(harness: RouterTestingHarness): InterviewScheduleForm {
    return harness.routeDebugElement!.query(By.directive(InterviewScheduleForm)).injector.get(InterviewScheduleForm);
  }

  function click(harness: RouterTestingHarness, label: string): void {
    const button = Array.from(harness.routeNativeElement!.querySelectorAll('button'))
      .find((element) => element.textContent?.trim() === label);
    if (!button) throw Error(`Missing button ${label}`);
    button.click();
    harness.detectChanges();
  }

  async function openSchedule() {
    const harness = await RouterTestingHarness.create(schedulePath);
    http.expectOne({ method: 'GET', url: applicationApi }).flush(application);
    const rounds = http.expectOne((req) => req.url === '/api/v1/interviews' && req.method === 'GET');
    expect(rounds.request.params.get('applicationId')).toBe(applicationId);
    rounds.flush(result({ items: [detail.schedule], page: 1, pageSize: 100, totalCount: 1 }));
    harness.detectChanges();
    return harness;
  }

  async function openDetails(response = detail, stage = 'Interview') {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(`${listPath}/${interviewId}`, InterviewDetails);
    http.expectOne({ method: 'GET', url: interviewApi }).flush(result(response));
    if (profile()?.role === 'HRManager' && response.schedule.status === 'Scheduled') {
      http.expectOne({ method: 'GET', url: applicationApi }).flush({ ...application, stage });
    }
    harness.detectChanges();
    return { harness, page };
  }

  beforeEach(() => {
    signIn('HRManager');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        provideRouter([
          { path: 'workspace/people', children: PEOPLE_ROUTES },
          { path: 'workspace/access-denied', component: Denied },
        ]),
        { provide: AuthService, useValue: { profile, isAuthenticated: () => profile() !== null } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads verified context and rounds, sends API-098 once, and navigates to the created record', async () => {
    const harness = await openSchedule();
    expect(harness.routeNativeElement?.textContent).toContain('Recorded rounds: 1');
    expect(harness.routeNativeElement?.textContent).toContain(application.jobTitle);
    const form = editor(harness);
    form.form.patchValue(inputs);
    form.submit();
    form.submit();
    const request = http.expectOne({ method: 'POST', url: scheduleApi });
    expect(request.request.body).toEqual({
      label: inputs.label, roundNumber: 2, startsAtUtc: '2099-02-04T03:30:00.000Z',
      endsAtUtc: '2099-02-04T04:30:00.000Z', mode: 'Online', location: inputs.location,
      interviewers: inputs.interviewers, applicationRowVersion: application.rowVersion,
    });
    request.flush(result(detail));
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(`${listPath}/${interviewId}?applicationId=${applicationId}`);
    http.expectOne(interviewApi).flush(result({ ...detail, hrDetails: null }));
  });

  it('falls back to the filtered list when scheduling succeeds without a returned ID', async () => {
    const harness = await openSchedule();
    const form = editor(harness);
    form.form.patchValue(inputs);
    form.submit();
    http.expectOne(scheduleApi).flush(result(null));
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe(`${listPath}?applicationId=${applicationId}`);
    const req = http.expectOne((req) => req.url === '/api/v1/interviews');
    expect(req.request.params.get('applicationId')).toBe(applicationId);
    req.flush(result({ items: [], page: 1, pageSize: 20, totalCount: 0 }));
  });

  for (const role of ['Candidate', 'Employee', 'CEO'] as const) {
    it(`denies ${role} the scheduling route before loading application data`, async () => {
      signIn(role);
      await RouterTestingHarness.create(schedulePath);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
      http.expectNone(applicationApi);
    });
  }

  for (const update of [{ stage: 'Applied' }, { rowVersion: null }]) {
    it(`disables scheduling for application context ${JSON.stringify(update)}`, async () => {
      const harness = await RouterTestingHarness.create(schedulePath);
      http.expectOne(applicationApi).flush({ ...application, ...update });
      harness.detectChanges();
      expect(harness.routeNativeElement?.querySelector('form')).toBeNull();
      http.expectNone((req) => req.url === '/api/v1/interviews' || req.method === 'POST');
    });
  }

  it('checks required fields, used rounds, future and ordered times, and mode-specific location', async () => {
    const harness = await openSchedule();
    const form = editor(harness);
    form.submit();
    expect(form.validation()).toContain('whole round number');

    const cases = [
      { values: { roundNumber: 1 }, message: 'already recorded' },
      { values: { label: ' ' }, message: 'round label' },
      { values: { starts: '' }, message: 'valid start and end' },
      { values: { starts: '2001-01-01T12:00' }, message: 'in the future' },
      { values: { ends: inputs.starts }, message: 'after the start' },
      { values: { location: 'http://meet.example.test/' }, message: 'valid HTTPS' },
      { values: { mode: 'Onsite', location: ' ' }, message: 'physical location' },
    ];
    for (const { values, message } of cases) {
      form.form.patchValue({ ...inputs, ...values });
      form.submit();
      expect(form.validation()).toContain(message);
    }
    http.expectNone(scheduleApi);
    form.form.patchValue({ ...inputs, mode: 'Onsite', location: 'Room 4' });
    form.submit();
    const req = http.expectOne(scheduleApi);
    expect(req.request.body).toMatchObject({ mode: 'Onsite', location: 'Room 4' });
    req.flush({ success: false, code: 'ValidationError' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Check the form values');
    expect(form.form.controls.location.value).toBe('Room 4');
    http.expectNone(scheduleApi);
  });

  it('preserves inputs and blocks another mutation on conflict until context is reloaded', async () => {
    const harness = await openSchedule();
    const form = editor(harness);
    form.form.patchValue(inputs);
    form.submit();
    http.expectOne(scheduleApi).flush({ message: 'private error' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(form.form.controls.label.value).toBe(inputs.label);
    expect(harness.routeNativeElement?.textContent).toContain('Reload the latest data');
    expect(harness.routeNativeElement?.textContent).not.toContain('private error');
    form.submit();
    http.expectNone(scheduleApi);
    click(harness, 'Reload latest application');
    http.expectOne(applicationApi).flush({ ...application, rowVersion: 'new-version', stage: 'Applied' });
  });

  it('explains a missing scorecard on the application revision', async () => {
    const harness = await openSchedule();
    const form = editor(harness);
    form.form.patchValue(inputs);
    form.submit();
    http.expectOne(scheduleApi).flush(
      { code: 'InterviewScorecardUnavailable', message: 'Private server detail' },
      { status: 409, statusText: 'Conflict' },
    );
    harness.detectChanges();

    expect(harness.routeNativeElement?.textContent).toContain('vacancy revision needs an interview scorecard');
    expect(harness.routeNativeElement?.textContent).not.toContain('Private server detail');
    form.submit();
    http.expectNone(scheduleApi);
  });

  it('keeps form values on network failure without retrying API-098', async () => {
    const harness = await openSchedule();
    const form = editor(harness);
    form.form.patchValue(inputs);
    form.submit();
    http.expectOne(scheduleApi).error(new ProgressEvent('error'));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Unable to connect');
    expect(form.form.controls.label.value).toBe(inputs.label);
    http.expectNone(scheduleApi);
  });

  it('sends exact API-100 fields and uses the refreshed interview token for the next change', async () => {
    const { harness, page } = await openDetails();
    click(harness, 'Reschedule interview');
    const form = editor(harness);
    expect(form.form.controls.starts.value).toContain('2099-02-03T09:00');
    form.form.patchValue({ starts: inputs.starts, ends: inputs.ends, reason: 'New availability' });
    form.submit();
    const req = http.expectOne({ url: `${interviewApi}/reschedules`, method: 'POST' });
    expect(req.request.body).toEqual({
      label: detail.schedule.label, mode: 'Online', location: detail.schedule.location,
      startsAtUtc: '2099-02-04T03:30:00.000Z', endsAtUtc: '2099-02-04T04:30:00.000Z',
      interviewers: 'Original panel', reason: 'New availability', rowVersion: detail.hrDetails!.rowVersion,
    });
    req.flush(result(detail));
    http.expectOne(interviewApi).flush(result({
      ...detail, schedule: { ...detail.schedule, startsAtUtc: '2099-02-04T03:30:00Z' },
      hrDetails: { ...detail.hrDetails!, rowVersion: 'refreshed-token' },
    }));
    http.expectOne(applicationApi).flush(application);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Interview rescheduled.');
    click(harness, 'Cancel interview');
    page.cancellation.setValue({ reason: 'New reason', confirmed: true });
    page.cancel();
    const cancel = http.expectOne({ url: `${interviewApi}/cancellations`, method: 'POST' });
    expect(cancel.request.body).toEqual({ reason: 'New reason', rowVersion: 'refreshed-token' });
    cancel.flush(result(detail));
    http.expectOne(interviewApi).flush(result({ ...detail, schedule: { ...detail.schedule, status: 'Cancelled' } }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Interview cancelled.');
    expect(harness.routeNativeElement?.textContent).not.toContain('Confirm cancellation');
  });

  it('requires cancellation confirmation and prevents duplicate requests even on failure', async () => {
    const { harness, page } = await openDetails();
    click(harness, 'Cancel interview');
    page.cancellation.controls.reason.setValue('  Candidate unavailable  ');
    page.cancel();
    http.expectNone(`${interviewApi}/cancellations`);
    expect(page.validation()).toContain('confirm the cancellation');
    page.cancellation.controls.confirmed.setValue(true);
    page.cancel();
    page.cancel();
    const req = http.expectOne({ url: `${interviewApi}/cancellations`, method: 'POST' });
    expect(req.request.body).toEqual({ reason: 'Candidate unavailable', rowVersion: detail.hrDetails!.rowVersion });
    req.flush({ success: false, code: 'Conflict', data: null });
    expect(page.failure()?.conflict).toBe(true);
    expect(page.cancellation.controls.reason.value).toBe('  Candidate unavailable  ');
    page.cancel();
    http.expectNone(`${interviewApi}/cancellations`);
  });

  for (const role of ['Candidate', 'Employee'] as const) {
    it(`keeps detail workflows unavailable for ${role}`, async () => {
      signIn(role);
      const { harness } = await openDetails();
      expect(harness.routeNativeElement?.textContent).not.toContain('Interview changes');
      http.expectNone(applicationApi);
    });
  }

  it('hides changes outside the Interview application stage', async () => {
    const { harness } = await openDetails(detail, 'Rejected');
    expect(harness.routeNativeElement?.textContent).not.toContain('Interview changes');
  });

  it('allows cancellation but hides rescheduling once feedback exists', async () => {
    const { harness } = await openDetails({
      ...detail, hrDetails: { ...detail.hrDetails!, currentFeedbackVersion: 1 },
    });
    expect(harness.routeNativeElement?.textContent).toContain('Cancel interview');
    expect(harness.routeNativeElement?.textContent).not.toContain('Reschedule interview');
  });
});
