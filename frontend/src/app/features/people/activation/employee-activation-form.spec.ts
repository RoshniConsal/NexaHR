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
import { ApplicationWorkEmailVerificationResponse, EmployeeActivationResponse } from './activation.models';
import { EmployeeActivationForm } from './employee-activation-form';
import { WorkEmailVerification } from './work-email-verification';

@Component({ template: 'Denied' })
class Denied {}

describe('Employee activation workflow', () => {
  const applicationId = '11111111-1111-4111-8111-111111111111';
  const otherId = '22222222-2222-4222-8222-222222222222';
  const offerId = '33333333-3333-4333-8333-333333333333';
  const versionId = '44444444-4444-4444-8444-444444444444';
  const nextVersionId = '55555555-5555-4555-8555-555555555555';
  const verificationId = '66666666-6666-4666-8666-666666666666';
  const vacancyId = '77777777-7777-4777-8777-777777777777';
  const revisionId = '88888888-8888-4888-8888-888888888888';
  const departmentId = '99999999-9999-4999-8999-999999999999';
  const employeeId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const appApi = `/api/v1/applications/${applicationId}`;
  const activationApi = appApi + '/activation';
  const verificationApi = appApi + '/work-email-verifications';
  const vacancyApi = `/api/v1/vacancies/${vacancyId}`;
  const path = `/workspace/people/applications/${applicationId}/activation`;
  const email = 'Employee@example.test';
  const appToken = 'app+/original=';
  const versionToken = 'issued+/original=';
  const org = 'Engineering';
  const application = {
    applicationId, vacancyId, vacancyRevisionId: revisionId, stage: 'OfferAccepted', rowVersion: appToken,
    candidateName: 'Test candidate', jobTitle: 'Test engineer', departmentName: org,
  };
  const offer = {
    offerId, offerVersionId: versionId, applicationId, vacancyId, vacancyRevisionId: revisionId, version: 2,
    currentVersion: 2, position: 'Test engineer', terms: 'Test terms', proposedJoiningDate: '2020-02-28',
    rowVersion: versionToken, hrDetails: { applicationRowVersion: appToken, offerRowVersion: 'offer+/never-use=' },
    status: 'Accepted', responseDeadlineUtc: '2020-02-01T00:00:00Z',
    response: { version: 2, decision: 'Accept', acknowledgedTerms: true, respondedAtUtc: '2020-01-10T00:00:00Z' },
  };
  const confirmed: ApplicationWorkEmailVerificationResponse = {
    applicationId, offerVersionId: versionId, verificationId, status: 'Confirmed',
    createdAtUtc: '2020-01-11T00:00:00Z', expiresAtUtc: '2020-01-11T01:00:00Z', confirmedAtUtc: '2020-01-11T00:30:00Z',
  };
  const result: EmployeeActivationResponse = {
    activationId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', applicationId, offerVersionId: versionId,
    employeeId, userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', employeeNumber: 'EMP-015',
    applicationStage: 'Hired', role: 'Employee', joiningDate: offer.proposedJoiningDate,
    activatedAtUtc: '2020-01-12T20:00:00Z', allocatedOpeningNumber: 1, onboardingTaskCount: 7, isReplay: false,
  };
  const profile = signal<UserProfile | null>(null);
  let http: HttpTestingController;

  function signIn(role: AppRole): void {
    profile.set({ role, userId: 'test-hr', fullName: 'Test User', email: 'hr@example.test',
      isActive: true, emailConfirmed: true, phoneNumber: null });
  }

  function flushOffer(app = application, current = offer): void {
    http.expectOne({ method: 'GET', url: appApi }).flush(app);
    http.expectOne((req) => req.url === '/api/v1/offers' && req.params.get('applicationId') === applicationId)
      .flush({ items: [{ offerId, applicationId }], totalCount: 1, page: 1, pageSize: 2 });
    http.expectOne({ method: 'GET', url: `/api/v1/offers/${offerId}` }).flush(current);
  }

  function flushEmployment(app = application, current = offer, available = true, approved = true): void {
    flushOffer(app, current);
    http.expectOne(vacancyApi).flush({ vacancyId, publishedRevisionId: revisionId, status: 'Published' });
    http.expectOne(vacancyApi + '/revisions').flush({ vacancyId, revisions: [{
      vacancyRevisionId: revisionId, departmentId, openings: 2, submittedAtUtc: '2019-12-01T00:00:00Z',
      decision: { decision: approved ? 'Approved' : 'Rejected', approverRole: 'CEO' },
    }] });
    if (!approved) {
      http.expectNone((req) => req.url === '/api/v1/departments');
      return;
    }
    const list = http.expectOne((req) => req.url === '/api/v1/departments');
    expect(list.request.params.get('includeArchived')).toBe('false');
    list.flush({ items: [{ departmentId, name: org, isArchived: !available }], page: 1, pageSize: 100, totalCount: 1 });
  }

  async function open() {
    const harness = await RouterTestingHarness.create();
    const parent = await harness.navigateByUrl(path, WorkEmailVerification);
    flushOffer();
    harness.detectChanges();
    const form = harness.routeDebugElement!.query(By.directive(EmployeeActivationForm)).injector.get(EmployeeActivationForm);
    return { harness, parent, form };
  }

  function verifyEmail(parent: WorkEmailVerification, response = confirmed): void {
    parent.form.controls.workEmail.setValue(email);
    parent.choose('request');
    parent.form.controls.confirmed.setValue(true);
    parent.submit();
    http.expectOne({ method: 'POST', url: verificationApi }).flush(response);
  }

  async function prepared() {
    const page = await open();
    verifyEmail(page.parent);
    page.harness.detectChanges();
    page.form.prepare();
    flushEmployment();
    page.harness.detectChanges();
    return page;
  }

  function review(form: EmployeeActivationForm): void {
    form.form.controls.employeeNumber.setValue('  ' + result.employeeNumber + '  ');
    form.reviewActivation();
    form.form.controls.confirmed.setValue(true);
  }

  function submit(form: EmployeeActivationForm) {
    review(form);
    form.confirm();
    flushEmployment();
    return http.expectOne({ method: 'POST', url: activationApi });
  }

  beforeEach(() => {
    signIn('HRManager');
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(), provideHttpClientTesting(),
      provideRouter([
        { path: 'workspace/people', children: PEOPLE_ROUTES },
        { path: 'workspace/access-denied', component: Denied },
      ]),
      { provide: AuthService, useValue: { profile, isAuthenticated: () => !!profile() } },
    ] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requires confirmed verification, even when a matching pending record exists', async () => {
    const { harness, parent, form } = await open();
    verifyEmail(parent, { ...confirmed, status: 'Pending', confirmedAtUtc: null });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Prepare activation');
    form.prepare();
    http.expectNone(appApi);
    http.expectNone(activationApi);
  });

  it('uses the approved department and exact terms, validates the employee number, and posts fresh tokens only after confirmation', async () => {
    const { harness, form, parent } = await prepared();
    for (const text of [org, offer.position, '28 Feb 2020', email.toUpperCase(), 'Accepted offer version']) {
      expect(harness.routeNativeElement?.textContent).toContain(text);
    }
    form.form.controls.employeeNumber.setValue('x'.repeat(51));
    form.reviewActivation();
    expect(form.error()).toContain('50 characters');
    form.form.controls.employeeNumber.setValue('EMP\u0000');
    form.reviewActivation();
    expect(form.review()).toBeNull();
    form.form.controls.employeeNumber.setValue(result.employeeNumber);
    form.reviewActivation();
    form.confirm();
    expect(form.error()).toContain('Confirm');
    http.expectNone(activationApi);
    form.form.controls.confirmed.setValue(true);
    form.confirm();
    form.confirm();

    const freshApp = 'app+/fresh=';
    const freshVersion = 'issued+/fresh=';
    flushEmployment({ ...application, rowVersion: freshApp }, {
      ...offer, rowVersion: freshVersion, hrDetails: { ...offer.hrDetails, applicationRowVersion: freshApp },
    });
    const request = http.expectOne({ method: 'POST', url: activationApi });
    expect(request.request.headers.get('Idempotency-Key')).toMatch(/^[a-f0-9]{32}$/);
    expect(request.request.body).toEqual({
      offerVersionId: versionId, workEmailVerificationId: verificationId, employeeNumber: result.employeeNumber,
      departmentId, designation: offer.position, joiningDate: offer.proposedJoiningDate,
      applicationRowVersion: freshApp, offerVersionRowVersion: freshVersion,
    });
    form.confirm();
    expect(parent.activationLocked()).toBe(true);
    request.flush(result);
    http.expectOne(appApi).flush({ ...application, stage: 'Hired' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Employee activated successfully.');
    expect(harness.routeNativeElement?.textContent).toContain('Onboarding tasks created');
    expect(harness.routeNativeElement?.querySelector('app-employee-activation-form')?.textContent).toContain('7');
    expect(form.result()?.employeeId).toBe(employeeId);
    expect(harness.routeNativeElement?.querySelector('a[href$="/' + employeeId + '"]')?.getAttribute('href'))
      .toBe('/workspace/people/employees/' + employeeId);
    expect(harness.routeNativeElement?.querySelector('a[href$="/' + employeeId + '/onboarding"]')?.getAttribute('href'))
      .toBe('/workspace/people/employees/' + employeeId + '/onboarding');
    expect(harness.routeNativeElement?.textContent).not.toContain(employeeId);
    expect(profile()?.role).toBe('HRManager');
    http.expectNone((req) => req.method === 'POST');
  });

  it('replays the identical payload and key after a network failure even after a Hired refresh', async () => {
    const { harness, form, parent } = await prepared();
    const first = submit(form);
    first.error(new ProgressEvent('error'));
    expect(form.hasAttempt()).toBe(true);
    expect(parent.activationLocked()).toBe(true);
    http.expectNone(activationApi);
    form.reload();
    http.expectOne(appApi).flush({ ...application, stage: 'Hired' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Retry the same activation');
    expect(parent.confirmedVerification()).toBeNull();
    form.retry();
    form.retry();
    const retry = http.expectOne(activationApi);
    expect(retry.request.body).toEqual(first.request.body);
    expect(retry.request.headers.getAll('Idempotency-Key')).toEqual(first.request.headers.getAll('Idempotency-Key'));
    retry.flush({ ...result, isReplay: true });
    http.expectOne(appApi).flush({ ...application, stage: 'Hired' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('result of the original activation');
    form.retry();
    http.expectNone((req) => req.method === 'POST');
  });

  it('retains the submitted key on a service error and requires reload after conflicting key reuse', async () => {
    const { form } = await prepared();
    const first = submit(form);
    first.flush(null, { status: 503, statusText: 'Service Unavailable' });
    http.expectNone(activationApi);
    form.retry();
    const second = http.expectOne(activationApi);
    expect(second.request.headers.get('Idempotency-Key')).toBe(first.request.headers.get('Idempotency-Key'));
    expect(second.request.body).toEqual(first.request.body);
    second.flush({ errorCode: 'IdempotencyKeyConflict', message: 'Private backend detail' },
      { status: 409, statusText: 'Conflict' });
    expect(form.reloadRequired()).toBe(true);
    expect(form.error()).not.toContain('Private backend detail');
    expect(form.form.controls.employeeNumber.value.trim()).toBe(result.employeeNumber);
    form.confirm();
    http.expectNone((req) => req.method === 'POST');
  });

  it('clears the review and requires renewed confirmation when employment changes during preflight', async () => {
    const { form } = await prepared();
    review(form);
    form.confirm();
    flushEmployment(application, { ...offer, proposedJoiningDate: '2020-03-01' });
    expect(form.review()).toBeNull();
    expect(form.form.controls.confirmed.value).toBe(false);
    expect(form.material()?.joiningDate).toBe('2020-03-01');
    http.expectNone((req) => req.method === 'POST');
  });

  it('blocks activation when refreshed offer version no longer matches the verification or approval is unavailable', async () => {
    const { form } = await prepared();
    review(form);
    form.confirm();
    flushEmployment(application, { ...offer, offerVersionId: nextVersionId });
    expect(form.reloadRequired()).toBe(true);
    http.expectNone(activationApi);

    form.reload();
    flushOffer();
  });

  it('withholds activation when the approved department is archived', async () => {
    const { harness, parent, form } = await open();
    verifyEmail(parent);
    harness.detectChanges();
    form.prepare();
    flushEmployment(application, offer, false);
    expect(form.material()).toBeNull();
    expect(form.error()).toContain('department is unavailable');
    http.expectNone(activationApi);
  });

  it('requires CEO approval for the published revision', async () => {
    const { harness, parent, form } = await open();
    verifyEmail(parent);
    harness.detectChanges();
    form.prepare();
    flushEmployment(application, offer, true, false);
    expect(form.material()).toBeNull();
    expect(form.error()).toContain('approved employment terms');
    http.expectNone(activationApi);
  });

  it('invalidates preparation when the email changes and isolates late activation responses across applications', async () => {
    const { harness, parent, form } = await prepared();
    parent.form.controls.workEmail.setValue('different@example.test');
    harness.detectChanges();
    expect(form.material()).toBeNull();
    verifyEmail(parent);
    harness.detectChanges();
    form.prepare();
    flushEmployment();
    const request = submit(form);
    await harness.navigateByUrl(path.replace(applicationId, otherId), WorkEmailVerification);
    http.expectOne(`/api/v1/applications/${otherId}`).flush({ ...application, applicationId: otherId, stage: 'Interview' });
    request.flush(result);
    expect(form.result()).toBeNull();
    expect(form.hasAttempt()).toBe(false);
    expect(parent.activationLocked()).toBe(false);
    http.expectNone(appApi);
  });

  it('rechecks the HR role after verification and activation preflight reads', async () => {
    const { parent, form } = await prepared();
    parent.choose('check');
    parent.form.controls.confirmed.setValue(true);
    parent.submit();
    signIn('Employee');
    flushOffer();
    http.expectNone(verificationApi);
    expect(parent.failure()?.message).toContain('authorized HR session');

    signIn('HRManager');
    review(form);
    form.confirm();
    signIn('Employee');
    flushEmployment();
    http.expectNone(activationApi);
    expect(form.hasAttempt()).toBe(false);
    expect(form.review()).toBeNull();
  });

  it('moves focus to confirmation and restores it when editing the employee number', async () => {
    const { harness, form } = await prepared();
    form.form.controls.employeeNumber.setValue(result.employeeNumber);
    const control = (label: string) => Array.from(
      harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('button'),
    ).find((button) => button.textContent?.trim() === label)!;
    control('Review activation').click();
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(document.activeElement?.getAttribute('formcontrolname')).toBe('confirmed');
    expect(document.activeElement?.closest('app-employee-activation-form')).not.toBeNull();
    control('Edit employee number').click();
    harness.detectChanges();
    await harness.fixture.whenStable();
    expect(document.activeElement?.getAttribute('formcontrolname')).toBe('employeeNumber');
    http.expectNone(activationApi);
  });

  it('keeps the exact attempt for the backend transaction-concurrency response', async () => {
    const { form } = await prepared();
    const first = submit(form);
    first.flush({ errorCode: 'ActivationConcurrencyConflict', message: 'Test conflict' },
      { status: 409, statusText: 'Conflict' });
    http.expectNone(activationApi);
    form.retry();
    const retry = http.expectOne(activationApi);
    expect(retry.request.body).toEqual(first.request.body);
    expect(retry.request.headers.get('Idempotency-Key')).toBe(first.request.headers.get('Idempotency-Key'));
    retry.flush({ ...result, isReplay: true });
    http.expectOne(appApi).flush({ ...application, stage: 'Hired' });
    expect(form.result()?.isReplay).toBe(true);
  });

  for (const role of ['Candidate', 'Employee', 'CEO'] as const) {
    it(`denies ${role} access to activation`, async () => {
      signIn(role);
      await RouterTestingHarness.create(path);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
      http.expectNone(appApi);
    });
  }
});
