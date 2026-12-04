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
import { InterviewFeedbackForm } from './interview-feedback-form';
import { InterviewDetailsResponse, InterviewFeedbackResponse, InterviewHistoryResponse, InterviewHrDetails } from './interview.models';

@Component({ template: 'Access denied' })
class Denied {}

describe('Interview feedback, completion, and history', () => {
  const interviewId = '11111111-1111-4111-8111-111111111111';
  const applicationId = '22222222-2222-4222-8222-222222222222';
  const criterionId = '33333333-3333-4333-8333-333333333333';
  const secondCriterionId = '44444444-4444-4444-8444-444444444444';
  const detailPath = `/workspace/people/interviews/${interviewId}`;
  const api = `/api/v1/interviews/${interviewId}`;
  const applicationApi = `/api/v1/applications/${applicationId}`;
  const hr: InterviewHrDetails = {
    rowVersion: 'opaque+/iv=', applicationRowVersion: 'opaque+/app=',
    candidateUserId: '55555555-5555-4555-8555-555555555555', candidateName: 'Private candidate',
    interviewers: null, currentFeedbackVersion: 0, currentFeedback: null,
    criteria: [
      { vacancyCriterionId: criterionId, label: 'Problem solving' },
      { vacancyCriterionId: secondCriterionId, label: 'Communication' },
    ],
  };
  const details: InterviewDetailsResponse = {
    schedule: {
      interviewId, applicationId, vacancyId: '66666666-6666-4666-8666-666666666666',
      jobTitle: 'Test Engineer', roundNumber: 1, label: 'Technical',
      startsAtUtc: '2020-01-01T18:00:00Z', endsAtUtc: '2020-01-01T19:00:00Z',
      mode: 'Onsite', location: 'Room 1', status: 'Scheduled',
    },
    createdAtUtc: '2019-12-20T00:00:00Z', cancelledAtUtc: null, completedAtUtc: null, hrDetails: hr,
  };
  const feedback: InterviewFeedbackResponse = {
    feedbackId: '77777777-7777-4777-8777-777777777777', version: 3,
    recommendation: 'Proceed', summary: 'Private saved summary', reviewerUserId: 'hidden-reviewer-id',
    createdAtUtc: '2020-01-01T20:00:00Z',
    ratings: [
      { vacancyCriterionId: criterionId, criterionLabel: 'Problem solving', rating: 4, evidenceComment: 'Clear reasoning' },
      { vacancyCriterionId: secondCriterionId, criterionLabel: 'Communication', rating: 5, evidenceComment: 'Clear explanation' },
    ],
  };
  const assessed = {
    ...details, hrDetails: { ...hr, currentFeedbackVersion: 3, currentFeedback: feedback },
  };
  const history: InterviewHistoryResponse = {
    interviewId, feedbackHistory: [feedback],
    scheduleHistory: [
      {
        eventId: 'first', sequence: 1, action: 'Scheduled',
        createdAtUtc: '2019-12-21T19:00:00Z',
        previousStartsAtUtc: null, previousEndsAtUtc: null, previousMode: null, previousLocation: null,
        newStartsAtUtc: details.schedule.startsAtUtc, newEndsAtUtc: details.schedule.endsAtUtc,
        newMode: 'Onsite', newLocation: 'Private original location', reason: null, actorUserId: 'hidden-actor-id',
      },
      {
        eventId: 'second', sequence: 2, action: 'Rescheduled',
        createdAtUtc: '2019-12-22T19:00:00Z',
        previousStartsAtUtc: details.schedule.startsAtUtc, previousEndsAtUtc: details.schedule.endsAtUtc,
        previousMode: 'Onsite', previousLocation: 'Private original location',
        newStartsAtUtc: '2020-01-02T19:00:00Z', newEndsAtUtc: '2020-01-02T20:00:00Z',
        newMode: 'Online', newLocation: 'Private updated location', reason: 'Private rescheduling reason',
        actorUserId: 'hidden-actor-id',
      },
      {
        eventId: 'third', sequence: 3, action: 'Cancelled',
        createdAtUtc: '2019-12-23T19:00:00Z',
        previousStartsAtUtc: '2020-01-02T19:00:00Z', previousEndsAtUtc: '2020-01-02T20:00:00Z',
        previousMode: 'Online', previousLocation: 'Private updated location',
        newStartsAtUtc: null, newEndsAtUtc: null, newMode: null, newLocation: null,
        reason: 'Private cancellation reason', actorUserId: 'hidden-actor-id',
      },
    ],
  };

  const profile = signal<UserProfile | null>(null);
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

  function flushDetails(value: InterviewDetailsResponse, stage = 'Interview'): void {
    http.expectOne({ method: 'GET', url: api }).flush(result(value));
    if (profile()?.role === 'HRManager' && value.schedule.status === 'Scheduled' && value.hrDetails?.rowVersion) {
      http.expectOne({ method: 'GET', url: applicationApi }).flush({ applicationId, stage });
    }
  }

  async function open(value = details, stage = 'Interview') {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(detailPath, InterviewDetails);
    flushDetails(value, stage);
    harness.detectChanges();
    return { harness, page };
  }

  function click(harness: RouterTestingHarness, label: string): void {
    const button = Array.from(harness.routeNativeElement!.querySelectorAll('button'))
      .find((element) => element.textContent?.trim() === label);
    if (!button) throw Error(`Missing button ${label}`);
    button.click();
    harness.detectChanges();
  }

  function editor(harness: RouterTestingHarness): InterviewFeedbackForm {
    return harness.routeDebugElement!.query(By.directive(InterviewFeedbackForm)).injector.get(InterviewFeedbackForm);
  }

  function fill(form: InterviewFeedbackForm): void {
    form.form.patchValue({
      recommendation: 'Hold', summary: '  New private summary  ',
      ratings: [{ rating: 3, evidenceComment: '  Test evidence  ' }, { rating: 5, evidenceComment: 'Second evidence' }],
    });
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

  it('uses backend criteria and validates recommendation, summary, and every score and evidence field', async () => {
    const { harness } = await open();
    const text = () => harness.routeNativeElement?.textContent;
    expect(text()).not.toContain('Complete interview');
    click(harness, 'Record private feedback');
    expect(text()).toContain('Problem solving');
    expect(text()).toContain('Communication');
    const form = editor(harness);
    form.form.controls.recommendation.setValue('Unknown');
    form.submit();
    expect(form.validation()).toContain('recommendation');
    form.form.controls.recommendation.setValue('Proceed');
    form.submit();
    expect(form.validation()).toContain('summary');
    fill(form);
    form.form.controls.ratings.at(0).controls.rating.setValue(6);
    form.submit();
    expect(form.validation()).toContain('score from 1 to 5');
    form.form.controls.ratings.at(0).controls.rating.setValue(1);
    form.form.controls.ratings.at(1).controls.evidenceComment.setValue(' ');
    form.submit();
    expect(form.validation()).toContain('Communication');
    http.expectNone(`${api}/feedback`);
  });

  it('saves the exact API-102 scorecard once and refreshes the latest version', async () => {
    const { harness } = await open();
    click(harness, 'Record private feedback');
    const form = editor(harness);
    fill(form);
    form.submit();
    form.submit();
    const request = http.expectOne({ method: 'PUT', url: `${api}/feedback` });
    expect(request.request.body).toEqual({
      recommendation: 'Hold', summary: 'New private summary', rowVersion: hr.rowVersion,
      ratings: [{ vacancyCriterionId: criterionId, rating: 3, evidenceComment: 'Test evidence' },
        { vacancyCriterionId: secondCriterionId, rating: 5, evidenceComment: 'Second evidence' }],
    });
    request.flush(result(assessed));
    flushDetails(assessed);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Private feedback saved.');
    expect(harness.routeNativeElement?.textContent).toContain('Version 3');
    expect(harness.routeNativeElement?.textContent).toContain('Complete interview');
    http.expectNone(`${api}/completion`);
  });

  it('prefills permitted revisions and requires a reload after a stale feedback conflict', async () => {
    const { harness } = await open(assessed);
    expect(harness.routeNativeElement?.textContent).toContain(feedback.summary);
    click(harness, 'Revise private feedback');
    const form = editor(harness);
    expect(form.form.controls.summary.value).toBe(feedback.summary);
    expect(form.form.controls.ratings.at(1).getRawValue()).toEqual({ rating: 5, evidenceComment: 'Clear explanation' });
    form.form.controls.summary.setValue('Edited summary');
    form.submit();
    const request = http.expectOne({ method: 'PUT', url: `${api}/feedback` });
    expect(request.request.body).toMatchObject({ rowVersion: hr.rowVersion, summary: 'Edited summary' });
    request.flush({ success: false, code: 'Conflict' }, { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(form.form.controls.summary.value).toBe('Edited summary');
    expect(harness.routeNativeElement?.textContent).toContain('Reload the latest data');
    form.submit();
    http.expectNone(`${api}/feedback`);
    click(harness, 'Reload latest interview');
    flushDetails({ ...assessed, hrDetails: { ...assessed.hrDetails, rowVersion: 'new-version' } });
    harness.detectChanges();
    click(harness, 'Revise private feedback');
    editor(harness).submit();
    const revised = http.expectOne(`${api}/feedback`);
    expect(revised.request.body).toMatchObject({ rowVersion: 'new-version' });
    revised.flush({ success: false, code: 'ValidationError', message: 'Hidden raw error' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Check the form values');
    expect(harness.routeNativeElement?.textContent).not.toContain('Hidden raw error');
  });

  it('preserves entered feedback after network failure and makes no automatic retry', async () => {
    const { harness } = await open();
    click(harness, 'Record private feedback');
    const form = editor(harness);
    fill(form);
    form.submit();
    http.expectOne(`${api}/feedback`).error(new ProgressEvent('error'));
    harness.detectChanges();
    expect(form.form.controls.summary.value).toBe('  New private summary  ');
    expect(harness.routeNativeElement?.textContent).toContain('Unable to connect');
    http.expectNone(`${api}/feedback`);
  });

  it('requires confirmation, sends the exact latest feedback version once, and refreshes completion', async () => {
    const { harness, page } = await open(assessed);
    click(harness, 'Complete interview');
    expect(harness.routeNativeElement?.textContent).toContain('using feedback version 3');
    page.complete();
    expect(page.validation()).toContain('Confirm');
    http.expectNone(`${api}/completion`);
    page.completion.controls.confirmed.setValue(true);
    page.complete();
    page.complete();
    const request = http.expectOne({ method: 'POST', url: `${api}/completion` });
    expect(request.request.body).toEqual({ rowVersion: hr.rowVersion, feedbackVersion: 3 });
    request.flush(result(assessed));
    flushDetails({
      ...assessed, schedule: { ...details.schedule, status: 'Completed' },
      completedAtUtc: '2020-01-02T00:00:00Z',
    });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Interview completed.');
    expect(harness.routeNativeElement?.querySelector('.status')?.textContent).toBe('Completed');
    expect(harness.routeNativeElement?.textContent).not.toContain('Interview changes');
  });

  it('blocks a second completion on a stale feedback version', async () => {
    const { harness, page } = await open(assessed);
    click(harness, 'Complete interview');
    page.completion.controls.confirmed.setValue(true);
    page.complete();
    http.expectOne(`${api}/completion`).flush({ success: false, code: 'Conflict' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Reload the latest data');
    page.complete();
    http.expectNone(`${api}/completion`);
  });

  it('keeps evaluation unavailable before the interview ends or outside the Interview stage', async () => {
    const future = { ...assessed, schedule: { ...details.schedule, endsAtUtc: '2099-01-01T00:00:00Z' } };
    const { harness, page } = await open(future);
    expect(page.canAssess()).toBe(false);
    expect(page.canComplete()).toBe(false);
    page.reload();
    flushDetails(assessed, 'OfferSent');
    expect(page.canAssess()).toBe(false);
    expect(page.canComplete()).toBe(false);
  });

  it('withholds completion when feedback does not match the current version or scorecard', async () => {
    const { page } = await open({ ...assessed, hrDetails: { ...assessed.hrDetails, currentFeedbackVersion: 4 } });
    expect(page.canComplete()).toBe(false);
    page.reload();
    flushDetails({ ...assessed, hrDetails: {
      ...assessed.hrDetails, currentFeedback: { ...feedback, ratings: [feedback.ratings[0]] },
    } });
    expect(page.canComplete()).toBe(false);
  });

  it('loads history on demand and renders authorized events and feedback in Colombo time', async () => {
    const { harness } = await open(assessed);
    http.expectNone(`${api}/history`);
    click(harness, 'Show history');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).toContain('Loading interview history');
    http.expectOne({ method: 'GET', url: `${api}/history` }).flush(result(history));
    harness.detectChanges();
    const content = harness.routeNativeElement?.querySelector('#interview-history-content')?.textContent;
    for (const expected of ['Original schedule', 'Rescheduled', 'Updated schedule', 'Cancelled',
      '22 Dec 2019', '00:30', 'Private rescheduling reason', 'Private HR feedback history', feedback.summary]) {
      expect(content).toContain(expected);
    }
    expect(content).not.toContain('hidden-actor-id');
    expect(content).not.toContain(feedback.reviewerUserId);
  });

  it('shows history errors, retries the read, and renders an empty response', async () => {
    const { harness } = await open();
    click(harness, 'Show history');
    await harness.fixture.whenStable();
    http.expectOne(`${api}/history`).flush({ message: 'Hidden error' }, { status: 500, statusText: 'Server Error' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Interview information could not be loaded');
    click(harness, 'Retry history');
    http.expectOne(`${api}/history`).flush(result({ interviewId, scheduleHistory: [], feedbackHistory: [] }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No schedule events');
    expect(harness.routeNativeElement?.textContent).toContain('No feedback revisions');
  });

  for (const role of ['Candidate', 'Employee'] as const) {
    it(`shows permitted schedule history and redacts private fields for ${role}`, async () => {
      signIn(role);
      const { harness } = await open(assessed);
      click(harness, 'Show history');
      await harness.fixture.whenStable();
      http.expectOne(`${api}/history`).flush(result(history));
      harness.detectChanges();
      const content = harness.routeNativeElement?.textContent;
      expect(content).toContain('Previous schedule');
      for (const privateValue of [feedback.summary, 'Private HR feedback', 'Private original location',
        'Private rescheduling reason', 'Private candidate', 'Complete interview']) {
        expect(content).not.toContain(privateValue);
      }
    });
  }

  it('denies CEO before loading interview details or history', async () => {
    signIn('CEO');
    await RouterTestingHarness.create(detailPath);
    expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
    http.expectNone((req) => req.url.startsWith(api));
  });

  it('cancels superseded details and clears private content and history on route changes', async () => {
    const { harness, page } = await open(assessed);
    click(harness, 'Show history');
    await harness.fixture.whenStable();
    const pendingHistory = http.expectOne(`${api}/history`);

    page.reload();
    const pendingDetail = http.expectOne(api);
    const nextId = '88888888-8888-4888-8888-888888888888';
    await harness.navigateByUrl(detailPath.replace(interviewId, nextId), InterviewDetails);
    expect(pendingDetail.cancelled).toBe(true);
    expect(pendingHistory.cancelled).toBe(true);
    expect(harness.routeNativeElement?.textContent).not.toContain(feedback.summary);

    http.expectOne(`/api/v1/interviews/${nextId}`).flush(result({
      ...details, schedule: { ...details.schedule, interviewId: nextId, jobTitle: 'Second interview' },
      hrDetails: null,
    }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Second interview');
    expect(harness.routeNativeElement?.textContent).not.toContain(feedback.summary);
    expect(harness.routeNativeElement?.querySelector('[aria-expanded]')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('clears a success notice when navigating directly to a different interview', async () => {
    const { harness, page } = await open(assessed);
    click(harness, 'Complete interview');
    page.completion.controls.confirmed.setValue(true);
    page.complete();
    http.expectOne(`${api}/completion`).flush(result(assessed));
    flushDetails({ ...assessed, schedule: { ...details.schedule, status: 'Completed' } });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Interview completed.');

    const nextId = '99999999-9999-4999-8999-999999999999';
    await harness.navigateByUrl(detailPath.replace(interviewId, nextId), InterviewDetails);
    http.expectOne(`/api/v1/interviews/${nextId}`).flush(result({
      ...details, schedule: { ...details.schedule, interviewId: nextId }, hrDetails: null,
    }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Interview completed.');
  });
});
