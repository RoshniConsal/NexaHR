import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { PEOPLE_ROUTES } from '../people.routes';
import { OfferDetails } from './offer-details';
import { OfferIssue } from './offer-issue';
import { OfferDetailsResponse } from './offer.models';

@Component({ template: 'Access denied' })
class Denied {}

describe('HR offer workflows', () => {
  const applicationId = '11111111-1111-4111-8111-111111111111';
  const vacancyId = '22222222-2222-4222-8222-222222222222';
  const revisionId = '33333333-3333-4333-8333-333333333333';
  const offerId = '44444444-4444-4444-8444-444444444444';
  const nextApplicationId = '55555555-5555-4555-8555-555555555555';
  const applicationApi = `/api/v1/applications/${applicationId}`;
  const issueApi = applicationApi + '/offers';
  const offerApi = `/api/v1/offers/${offerId}`;
  const issuePath = `/workspace/people/applications/${applicationId}/offers/issue`;
  const detailPath = `/workspace/people/offers/${offerId}`;
  const profile = signal<UserProfile | null>(null);
  const application = {
    applicationId, vacancyId, vacancyRevisionId: revisionId, jobTitle: 'Test engineer',
    departmentName: 'Engineering', candidateName: 'Test Candidate', stage: 'Interview',
    rowVersion: 'app+/version=', appliedAtUtc: '2020-01-04T00:00:00Z',
  };
  const vacant = {
    vacancyRevisionId: revisionId, revision: 1, title: 'Test engineer', employmentType: 'FullTime',
    openings: 1, submittedAtUtc: '2020-01-01T00:00:00Z',
    criteria: [{ kind: 'InterviewCriterion' }],
    decision: { decision: 'Approved', approverRole: 'CEO', atUtc: '2020-01-02T00:00:00Z' },
  };
  const offer: OfferDetailsResponse = {
    offerId, applicationId, vacancyId, vacancyRevisionId: revisionId,
    offerVersionId: '66666666-6666-4666-8666-666666666666', version: 1, currentVersion: 1,
    position: application.jobTitle, employmentType: 'FullTime', proposedJoiningDate: '2099-02-10',
    terms: 'Original offer terms', status: 'AwaitingResponse',
    issuedAtUtc: '2020-01-06T00:00:00Z', responseDeadlineUtc: '2099-02-03T12:00:00Z',
    statusChangedAtUtc: null, rowVersion: 'issued+/version=', response: null, isResponseAllowed: false,
    hrDetails: {
      candidateUserId: '77777777-7777-4777-8777-777777777777', candidateName: 'Private candidate',
      issuedByUserId: '88888888-8888-4888-8888-888888888888', selectionReason: 'Private selection reason',
      candidateInterestConfirmation: null, offerRowVersion: 'offer+/version=', applicationRowVersion: application.rowVersion,
    },
    versions: [],
    history: [{
      sequence: 1, action: 'Issued', previousStatus: null, newStatus: 'AwaitingResponse',
      createdAtUtc: '2020-01-06T00:00:00Z', actorRole: 'HRManager', actorUserId: null, reason: null,
    }],
  };
  const withdrawn: OfferDetailsResponse = { ...offer, status: 'Withdrawn', statusChangedAtUtc: '2020-01-10T00:00:00Z' };
  const inputs = {
    proposedJoiningDate: '2099-02-10', terms: 'New offer terms\nSecond line', selectionReason: 'Test private reason',
    deadlineDate: '2099-02-05',
  };
  let http: HttpTestingController;

  function signIn(role: AppRole): void {
    profile.set({ role, userId: 'test-user', fullName: 'Test user', email: 'test@example.test',
      phoneNumber: null, isActive: true, emailConfirmed: true });
  }

  function flushContext({
    stage = 'Interview', existing = null, statuses = ['Completed', 'Cancelled'], version = application.rowVersion,
    approved = true, reviewReason = 'Reviewed after withdrawal',
  }: {
    stage?: string; existing?: OfferDetailsResponse | null; statuses?: readonly string[]; version?: string | null;
    approved?: boolean; reviewReason?: string;
  } = {}): void {
    http.expectOne({ method: 'GET', url: applicationApi }).flush({ ...application, stage, rowVersion: version });
    const list = http.expectOne((req) => req.url === '/api/v1/offers' && req.method === 'GET');
    expect(list.request.params.get('applicationId')).toBe(applicationId);
    list.flush({ items: existing ? [existing] : [], totalCount: existing ? 1 : 0, page: 1, pageSize: 2 });
    if (existing) http.expectOne({ method: 'GET', url: offerApi }).flush(existing);
    const interviews = http.expectOne((req) => req.url === '/api/v1/interviews' && req.method === 'GET');
    expect(interviews.request.params.get('applicationId')).toBe(applicationId);
    interviews.flush({ success: true, data: {
      items: statuses.map((status) => ({ status, applicationId, vacancyId })),
      totalCount: statuses.length, page: 1, pageSize: 100,
    } });
    http.expectOne(`/api/v1/vacancies/${vacancyId}`).flush({ vacancyId, publishedAtUtc: '2020-01-03T00:00:00Z' });
    http.expectOne(`/api/v1/vacancies/${vacancyId}/revisions`).flush({
      vacancyId, revisions: [approved ? vacant : { ...vacant, decision: null }],
    });
    http.expectOne(applicationApi + '/timeline').flush({ applicationId, currentStage: stage, events: [{
      fromStage: existing ? 'OfferSent' : 'Shortlisted', toStage: stage,
      atUtc: '2020-01-11T00:00:00Z', reason: reviewReason, actorRole: 'HRManager',
    }] });
  }

  async function openIssue(options?: Parameters<typeof flushContext>[0]) {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(issuePath, OfferIssue);
    flushContext(options);
    harness.detectChanges();
    return { harness, page };
  }

  function flushDetails(data = offer, version?: number): void {
    http.expectOne({ method: 'GET', url: offerApi + (version ? '?version=' + version : '') }).flush(data);
  }

  async function openWithdrawal() {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(detailPath, OfferDetails);
    flushDetails();
    http.expectOne(applicationApi).flush({ ...application, stage: 'OfferSent' });
    harness.detectChanges();
    return { harness, page };
  }

  function click(harness: RouterTestingHarness, label: string): void {
    const control = Array.from(harness.routeNativeElement!.querySelectorAll<HTMLElement>('button, a'))
      .find((element) => element.textContent?.trim() === label);
    if (!control) throw new Error(`Missing ${label}`);
    control.click();
    harness.detectChanges();
  }

  beforeEach(() => {
    signIn('HRManager');
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(), provideHttpClientTesting(),
      provideRouter([
        { path: 'workspace/people', children: PEOPLE_ROUTES },
        { path: 'workspace/access-denied', component: Denied },
      ]),
      { provide: AuthService, useValue: { profile, isAuthenticated: () => profile() !== null } },
    ] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('checks real context, requires review and confirmation, and issues once with the DateOnly deadline', async () => {
    const { harness, page } = await openIssue();
    expect(harness.routeNativeElement?.textContent).toContain(application.candidateName);
    expect(harness.routeNativeElement?.textContent).toContain('Vacancy revision');
    page.form.patchValue({ ...inputs, deadlineTime: '2099-02-01T09:00' });
    page.submit();
    http.expectNone(issueApi);
    click(harness, 'Review offer');
    expect(harness.routeNativeElement?.textContent).toContain(inputs.terms);
    page.submit();
    expect(page.validation()).toContain('Confirm');
    http.expectNone(issueApi);
    page.form.controls.confirmed.setValue(true);
    page.submit();
    page.submit();
    const request = http.expectOne({ method: 'POST', url: issueApi });
    expect(request.request.body).toEqual({ ...{
      proposedJoiningDate: inputs.proposedJoiningDate, terms: inputs.terms, selectionReason: inputs.selectionReason,
    }, responseDeadlineDate: inputs.deadlineDate, applicationRowVersion: application.rowVersion });
    request.flush(offer);
    page.submit();
    http.expectNone(issueApi);
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams['version']).toBe('1');
    flushDetails({ ...offer, status: 'Accepted' }, 1);
  });

  it('links to reissuance, verifies post-offer review and sends the UTC deadline and current offer token', async () => {
    const harness = await RouterTestingHarness.create(detailPath);
    flushDetails(withdrawn);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(offer.terms);
    click(harness, 'Review reissuance');
    await harness.fixture.whenStable();
    flushContext({ stage: 'UnderReview', existing: withdrawn });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('retains the terms of version 1');
    const page = await harness.navigateByUrl(TestBed.inject(Router).url, OfferIssue);
    page.form.patchValue({ ...inputs, deadlineFormat: 'timestamp', deadlineTime: '2099-02-05T00:15' });
    page.review();
    expect(page.validation()).toContain('candidate interest');
    page.form.controls.candidateInterestConfirmation.setValue('Candidate reconfirmed interest');
    page.review();
    page.form.controls.confirmed.setValue(true);
    page.submit();
    const request = http.expectOne({ method: 'POST', url: issueApi });
    expect(request.request.body).toEqual({
      proposedJoiningDate: inputs.proposedJoiningDate, terms: inputs.terms, selectionReason: inputs.selectionReason,
      applicationRowVersion: application.rowVersion, offerRowVersion: offer.hrDetails?.offerRowVersion,
      candidateInterestConfirmation: 'Candidate reconfirmed interest', responseDeadlineUtc: '2099-02-04T18:45:00.000Z',
    });
    const reissued: OfferDetailsResponse = { ...offer, version: 2, currentVersion: 2, terms: inputs.terms, status: 'Accepted' };
    request.flush(reissued);
    await harness.fixture.whenStable();
    flushDetails(reissued, 2);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Offer reissued.');
  });

  for (const role of ['Candidate', 'Employee', 'CEO'] as const) {
    it(`denies ${role} the issuance route without requesting context`, async () => {
      signIn(role);
      await RouterTestingHarness.create(issuePath);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
      http.expectNone(applicationApi);
    });
  }

  for (const [options, expected] of [
    [{ stage: 'Applied' }, 'requires the application to be in Interview'],
    [{ version: null }, 'current application version is unavailable'],
    [{ statuses: ['Cancelled'] }, 'At least one non-cancelled interview'],
    [{ statuses: ['Completed', 'Scheduled'] }, 'all non-cancelled rounds must be complete'],
    [{ approved: false }, 'approved vacancy revision'],
    [{ stage: 'OfferSent', existing: withdrawn }, 'return the application to UnderReview'],
    [{ stage: 'UnderReview', existing: withdrawn, reviewReason: '' }, 'stage history could not be verified'],
  ] as const) {
    it(`blocks issuance or reissuance when ${expected}`, async () => {
      const { harness } = await openIssue(options);
      expect(harness.routeNativeElement?.textContent).toContain(expected);
      expect(harness.routeNativeElement?.querySelector('form')).toBeNull();
      http.expectNone(issueApi);
    });
  }

  it('validates joining date, terms, private reason, and deadline before review', async () => {
    const { page } = await openIssue();
    for (const [change, message] of [
      [{ proposedJoiningDate: '2000-01-01' }, 'joining date'],
      [{ terms: ' ' }, 'offer terms'],
      [{ selectionReason: ' ' }, 'private selection reason'],
      [{ deadlineDate: '2000-01-01' }, 'deadline in the future'],
      [{ deadlineDate: '2099-02-15' }, 'cannot follow the joining date'],
    ] as const) {
      page.form.patchValue({ ...inputs, ...change });
      page.review();
      expect(page.reviewed()).toBe(false);
      expect(page.validation()).toContain(message);
    }
    http.expectNone(issueApi);
  });

  it('preserves drafts on validation and network failures, blocks stale tokens, and reloads before retry', async () => {
    const { page } = await openIssue();
    page.form.patchValue(inputs);
    page.review();
    page.form.controls.confirmed.setValue(true);
    page.submit();
    http.expectOne(issueApi).flush({ code: 'ValidationError', message: 'Private error' }, { status: 400, statusText: 'Bad Request' });
    expect(page.failure()?.message).toContain('Check the form values');
    expect(page.form.controls.terms.value).toBe(inputs.terms);
    http.expectNone(issueApi);

    page.submit();
    http.expectOne(issueApi).error(new ProgressEvent('error'));
    expect(page.failure()?.message).toContain('Unable to connect');
    http.expectNone(issueApi);

    page.submit();
    http.expectOne(issueApi).flush({ code: 'Conflict' }, { status: 409, statusText: 'Conflict' });
    page.submit();
    http.expectNone(issueApi);
    page.reload();
    flushContext({ version: 'new-app-token' });
    expect(page.form.controls.terms.value).toBe(inputs.terms);
    page.review();
    page.form.controls.confirmed.setValue(true);
    page.submit();
    const request = http.expectOne(issueApi);
    expect(request.request.body).toMatchObject({ applicationRowVersion: 'new-app-token' });
    request.error(new ProgressEvent('error'));
  });

  it('clears the old draft and ignores a superseded application mutation result', async () => {
    const { harness, page } = await openIssue();
    page.form.patchValue(inputs);
    page.review();
    page.form.controls.confirmed.setValue(true);
    page.submit();
    const first = http.expectOne(issueApi);
    await harness.navigateByUrl(issuePath.replace(applicationId, nextApplicationId), OfferIssue);
    expect(page.form.controls.terms.value).toBe('');
    first.flush(offer);
    http.expectOne(`/api/v1/applications/${nextApplicationId}`).flush(null, { status: 404, statusText: 'Not Found' });
    expect(TestBed.inject(Router).url).toContain(nextApplicationId);
    expect(page.saved()).toBe(false);
  });

  it('requires reason and confirmation and withdraws once using the issued-version token', async () => {
    const { harness, page } = await openWithdrawal();
    click(harness, 'Withdraw offer');
    page.withdraw();
    expect(page.validation()).toContain('withdrawal reason');
    page.withdrawal.controls.reason.setValue('  Test withdrawal reason  ');
    page.withdraw();
    http.expectNone(offerApi + '/withdrawals');
    page.withdrawal.controls.confirmed.setValue(true);
    page.withdraw();
    page.withdraw();
    const request = http.expectOne({ method: 'POST', url: offerApi + '/withdrawals' });
    expect(request.request.body).toEqual({ version: 1, reason: 'Test withdrawal reason', rowVersion: offer.rowVersion });
    request.flush(withdrawn);
    flushDetails(withdrawn);
    harness.detectChanges();
    const text = harness.routeNativeElement?.textContent;
    expect(text).toContain('Offer withdrawn.');
    expect(text).toContain(offer.terms);
    expect(text).not.toContain('Confirm withdrawal');
  });

  it('holds withdrawal on stale state and retains the reason across explicit reload', async () => {
    const { harness, page } = await openWithdrawal();
    click(harness, 'Withdraw offer');
    page.withdrawal.setValue({ reason: 'Test reason', confirmed: true });
    page.withdraw();
    http.expectOne(offerApi + '/withdrawals').flush(null, { status: 409, statusText: 'Conflict' });
    page.withdraw();
    http.expectNone(offerApi + '/withdrawals');
    page.reload();
    flushDetails({ ...offer, rowVersion: 'updated-version' });
    http.expectOne(applicationApi).flush({ ...application, stage: 'OfferSent' });
    expect(page.withdrawal.getRawValue()).toEqual({ reason: 'Test reason', confirmed: false });
  });

  for (const record of [
    { ...offer, currentVersion: 2 },
    { ...offer, status: 'Accepted' as const },
    { ...offer, status: 'Declined' as const },
    { ...offer, status: 'Expired' as const },
    { ...offer, responseDeadlineUtc: '2020-01-07T00:00:00Z' },
  ]) {
    it(`withholds withdrawal for version ${record.version}/${record.currentVersion} ${record.status} ${record.responseDeadlineUtc}`, async () => {
      const harness = await RouterTestingHarness.create(detailPath + '?version=1');
      flushDetails(record, 1);
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).not.toContain('Withdraw offer');
      http.expectNone(applicationApi);
    });
  }

  for (const role of ['Candidate', 'Employee'] as const) {
    it(`keeps ${role} read-only even when HR fields appear in the response`, async () => {
      signIn(role);
      const harness = await RouterTestingHarness.create(detailPath);
      flushDetails();
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).not.toContain('Withdraw offer');
      expect(harness.routeNativeElement?.textContent).not.toContain('Private selection reason');
      http.expectNone(applicationApi);
    });
  }
});
