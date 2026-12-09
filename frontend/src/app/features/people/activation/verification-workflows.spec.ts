import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { authInterceptor } from '../../../core/auth/auth.interceptor';
import { AuthService } from '../../../core/auth/auth.service';
import { PEOPLE_ROUTES } from '../people.routes';
import { ApplicationWorkEmailVerificationResponse } from './activation.models';
import { ConfirmApplicationWorkEmail } from './confirm-application-work-email';
import { WorkEmailVerification } from './work-email-verification';

@Component({ template: 'Redirected' })
class Redirected {}

describe('Activation work-email verification', () => {
  const applicationId = '11111111-1111-4111-8111-111111111111';
  const otherId = '22222222-2222-4222-8222-222222222222';
  const offerId = '33333333-3333-4333-8333-333333333333';
  const offerVersionId = '44444444-4444-4444-8444-444444444444';
  const otherVersionId = '55555555-5555-4555-8555-555555555555';
  const verificationId = '66666666-6666-4666-8666-666666666666';
  const applicationApi = `/api/v1/applications/${applicationId}`;
  const offerApi = `/api/v1/offers/${offerId}`;
  const verificationApi = applicationApi + '/work-email-verifications';
  const path = `/workspace/people/applications/${applicationId}/activation`;
  const publicPath = '/verify-application-work-email';
  const token = 'dE91'.repeat(16);
  const email = 'Employee@sample.test';
  const link = `${publicPath}?email=${encodeURIComponent(email)}&token=${token}&applicationId=${applicationId}`;
  const profile = signal<UserProfile | null>(null);
  const application = {
    applicationId, stage: 'OfferAccepted', rowVersion: 'app+/one=', jobTitle: 'Test job',
    departmentName: 'Test department', candidateName: 'Private candidate',
  };
  const offer = {
    offerId, applicationId, offerVersionId, position: 'Test engineer', currentVersion: 2, version: 2,
    proposedJoiningDate: '2030-03-02', rowVersion: 'accepted+/token=', status: 'Accepted',
    hrDetails: { applicationRowVersion: application.rowVersion },
    response: { version: 2, decision: 'Accept', acknowledgedTerms: true, respondedAtUtc: '2020-01-01T18:00:00Z' },
    responseDeadlineUtc: '2020-01-02T18:00:00Z',
  };
  const pending: ApplicationWorkEmailVerificationResponse = {
    applicationId, offerVersionId, verificationId, status: 'Pending',
    createdAtUtc: '2020-01-01T19:00:00Z', expiresAtUtc: '2020-01-01T20:00:00Z', confirmedAtUtc: null,
  };
  const confirmed: ApplicationWorkEmailVerificationResponse = {
    ...pending, status: 'Confirmed', confirmedAtUtc: '2020-01-01T19:30:00Z',
  };
  let http: HttpTestingController;

  function signIn(role: AppRole): void {
    profile.set({ role, userId: 'test-user', fullName: 'Test User', email: 'user@sample.test',
      phoneNumber: null, isActive: true, emailConfirmed: true });
  }

  function flushContext(app = application, current = offer): void {
    http.expectOne({ method: 'GET', url: applicationApi }).flush(app);
    const list = http.expectOne((request) => request.method === 'GET' && request.url === '/api/v1/offers');
    expect(list.request.params.get('applicationId')).toBe(applicationId);
    list.flush({ items: [{ offerId, applicationId }], totalCount: 1, page: 1, pageSize: 2 });
    http.expectOne({ method: 'GET', url: offerApi }).flush(current);
  }

  async function openHr(): Promise<{ harness: RouterTestingHarness; page: WorkEmailVerification }> {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(path, WorkEmailVerification);
    expect(harness.routeNativeElement?.textContent).toContain('Loading application');
    flushContext();
    harness.detectChanges();
    return { harness, page };
  }

  async function openPublic(url = link) {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(url, ConfirmApplicationWorkEmail);
    await harness.fixture.whenStable();
    harness.detectChanges();
    return { harness, page };
  }

  function prepare(page: WorkEmailVerification, action: 'request' | 'check'): void {
    page.choose(action);
    page.form.controls.confirmed.setValue(true);
    page.submit();
  }

  function click(harness: RouterTestingHarness, text: string): void {
    const button = Array.from(harness.routeNativeElement!.querySelectorAll('button'))
      .find((element) => element.textContent?.trim() === text);
    if (!button) throw new Error(`Missing button ${text}`);
    button.click();
    harness.detectChanges();
  }

  beforeEach(() => {
    signIn('HRManager');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
        provideRouter([
          { path: 'workspace/people', children: PEOPLE_ROUTES },
          { path: 'workspace/access-denied', component: Redirected },
          { path: 'login', component: Redirected },
          { path: 'verify-application-work-email', component: ConfirmApplicationWorkEmail },
        ]),
        { provide: AuthService, useValue: {
          profile, isAuthenticated: () => profile() !== null,
          getSessionGeneration: () => 0,
          accessToken: () => of(profile() ? 'test-bearer' : ''), clear: () => profile.set(null),
        } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.expectNone((request) => request.method === 'POST' && request.url.endsWith('/activation'));
    http.verify();
  });

  it('loads authorized context and requires explicit confirmation before sending the exact API-111 request', async () => {
    const { harness, page } = await openHr();
    expect(harness.routeNativeElement?.textContent).toContain(application.candidateName);
    expect(harness.routeNativeElement?.textContent).toContain(offer.position);
    http.expectNone((request) => request.method === 'POST');

    click(harness, 'Request verification');
    expect(page.validation()).toContain('valid work email');
    page.form.controls.workEmail.setValue('x'.repeat(250) + '@test.example');
    page.choose('request');
    expect(page.validation()).toContain('256');
    page.form.controls.workEmail.setValue('  ' + email + '  ');
    click(harness, 'Request verification');
    click(harness, 'Confirm request');
    http.expectNone(verificationApi);
    page.form.controls.confirmed.setValue(true);
    click(harness, 'Confirm request');
    page.submit();
    const request = http.expectOne({ method: 'POST', url: verificationApi });
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-bearer');
    expect(request.request.body).toEqual({ workEmail: email, offerVersionId, applicationRowVersion: application.rowVersion });
    request.flush(pending);
    harness.detectChanges();
    const content = harness.routeNativeElement?.textContent;
    expect(content).toContain('Pending');
    expect(content).toContain('Verification requested. The backend handles email delivery.');
    expect(content).toContain('2 Jan 2020');
    expect(content).toContain('00:30');
    expect(page.confirmedVerification()).toBeNull();
    http.expectNone(verificationApi);
  });

  it('checks only on explicit action, refreshes both tokens and retains the confirmed ID past its original deadline', async () => {
    const { harness, page } = await openHr();
    page.form.controls.workEmail.setValue(email);
    prepare(page, 'request');
    http.expectOne(verificationApi).flush(pending);
    http.expectNone(verificationApi);
    harness.detectChanges();
    click(harness, 'Check / renew verification');
    expect(harness.routeNativeElement?.textContent).toContain('may create or renew');
    http.expectNone(verificationApi);
    page.form.controls.confirmed.setValue(true);
    click(harness, 'Confirm check / renew');
    http.expectNone(verificationApi);
    const fresh = 'app+/new=';
    flushContext({ ...application, rowVersion: fresh }, {
      ...offer, rowVersion: 'accepted+/fresh=', hrDetails: { applicationRowVersion: fresh },
    });
    const second = http.expectOne(verificationApi);
    expect(second.request.body).toEqual({ workEmail: email, offerVersionId, applicationRowVersion: fresh });
    second.flush(confirmed);
    harness.detectChanges();
    expect(page.confirmedVerification()).toEqual({ normalizedWorkEmail: email.toUpperCase(), record: confirmed });
    expect(page.context()?.offer?.rowVersion).toBe('accepted+/fresh=');
    expect(harness.routeNativeElement?.textContent).toContain('Work email confirmed');
    page.form.controls.workEmail.setValue('another@sample.test');
    expect(page.confirmedVerification()).toBeNull();
    expect(page.verification()).toBeNull();
    http.expectNone(verificationApi);
  });

  it('invalidates a record when a fresh check finds a different accepted offer version', async () => {
    const { page } = await openHr();
    page.form.controls.workEmail.setValue(email);
    prepare(page, 'request');
    http.expectOne(verificationApi).flush(confirmed);
    prepare(page, 'check');
    flushContext(application, { ...offer, offerVersionId: otherVersionId });
    expect(page.verification()).toBeNull();
    expect(page.failure()?.conflict).toBe(true);
    http.expectNone(verificationApi);
  });

  it('discards a stale verification response after an application change', async () => {
    const { harness, page } = await openHr();
    page.form.controls.workEmail.setValue(email);
    prepare(page, 'request');
    const request = http.expectOne(verificationApi);
    await harness.navigateByUrl(path.replace(applicationId, otherId), WorkEmailVerification);
    http.expectOne(`/api/v1/applications/${otherId}`).flush({ ...application, applicationId: otherId, stage: 'Interview' });
    request.flush(confirmed);
    expect(page.verification()).toBeNull();
    expect(page.notice()).toBe('');
    expect(page.form.controls.workEmail.value).toBe('');
  });

  it('ignores an in-flight response after changing the email', async () => {
    const { page } = await openHr();
    page.form.controls.workEmail.setValue(email);
    prepare(page, 'request');
    const request = http.expectOne(verificationApi);
    page.form.controls.workEmail.setValue('different@sample.test');
    request.flush(confirmed);
    expect(page.verification()).toBeNull();
  });

  it('withholds requests when the application or accepted offer is ineligible', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(path, WorkEmailVerification);
    http.expectOne(applicationApi).flush({ ...application, stage: 'Interview' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('requires an application in OfferAccepted');
    page.reload();
    flushContext(application, { ...offer, currentVersion: 3 });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('exact accepted offer');
    expect(harness.routeNativeElement?.querySelector('form')).toBeNull();
    http.expectNone(verificationApi);
  });

  it('preserves input on network and rate-limit failures and reloads on concurrency conflict', async () => {
    const { page } = await openHr();
    page.form.controls.workEmail.setValue(email);
    prepare(page, 'request');
    http.expectOne(verificationApi).error(new ProgressEvent('error'));
    expect(page.failure()?.message).toContain('Unable to connect');
    expect(page.form.controls.workEmail.value).toBe(email);
    http.expectNone(verificationApi);
    page.submit();
    http.expectOne(verificationApi).flush(null, { status: 429, statusText: 'Too Many Requests' });
    expect(page.failure()?.message).toContain('Wait a minute');
    http.expectNone(verificationApi);
    page.submit();
    http.expectOne(verificationApi).flush({ errorCode: 'ApplicationNotEligible', message: 'Private error' },
      { status: 409, statusText: 'Conflict' });
    expect(page.failure()?.message).not.toContain('Private error');
    page.submit();
    http.expectNone(verificationApi);
    page.reload();
    const fresh = 'new-app';
    flushContext({ ...application, rowVersion: fresh }, { ...offer, hrDetails: { applicationRowVersion: fresh } });
    expect(page.form.controls.workEmail.value).toBe(email);
    prepare(page, 'request');
    const next = http.expectOne(verificationApi);
    expect(next.request.body.applicationRowVersion).toBe(fresh);
    next.flush(pending);
  });

  for (const role of ['Candidate', 'Employee', 'CEO'] as const) {
    it(`denies ${role} direct access before fetching HR context`, async () => {
      signIn(role);
      await RouterTestingHarness.create(path);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
      http.expectNone(applicationApi);
    });
  }

  it('scrubs the public URL, keeps the token out of content, and confirms without a session or bearer', async () => {
    profile.set(null);
    const { harness, page } = await openPublic();
    expect(TestBed.inject(Router).url).toBe(publicPath);
    expect(TestBed.inject(Location).path()).toBe(publicPath);
    expect(harness.routeNativeElement?.textContent).not.toContain(token);
    expect(harness.routeNativeElement?.textContent).not.toContain(email);
    http.expectNone((request) => request.method === 'POST');
    click(harness, 'Confirm Work Email');
    expect(harness.routeNativeElement?.textContent).toContain('Confirming');
    page.confirm();
    const request = http.expectOne({ method: 'POST', url: verificationApi + '/confirm' });
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.body).toEqual({ token });
    request.flush({ applicationId, verified: true });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('HR can continue the employee activation process');
    expect(harness.routeNativeElement?.querySelector('button')).toBeNull();
    expect(profile()).toBeNull();
  });

  for (const query of [
    `?token=${token}`, `?applicationId=${applicationId}`,
    `?applicationId=invalid&token=${token}`, `?applicationId=${applicationId}&token=${'G'.repeat(64)}`,
    `?applicationId=${applicationId}&token=${token}&token=${token}`,
  ]) {
    it(`rejects malformed public query fixture ${query.split('&').length}-part`, async () => {
      const { harness, page } = await openPublic(publicPath + query);
      expect(harness.routeNativeElement?.textContent).toContain('incomplete or invalid');
      expect(TestBed.inject(Router).url).toBe(publicPath);
      page.confirm();
      http.expectNone((request) => request.method === 'POST');
    });
  }

  it('treats invalid tokens as one terminal error and leaves retry to the user for rate limiting and network errors', async () => {
    const { page } = await openPublic();
    page.confirm();
    const limited = http.expectOne(verificationApi + '/confirm');
    expect(limited.request.headers.has('Authorization')).toBe(false);
    limited.flush(null, { status: 429, statusText: 'Too Many Requests' });
    expect(page.error()).toContain('Wait a minute');
    http.expectNone(verificationApi + '/confirm');
    page.confirm();
    http.expectOne(verificationApi + '/confirm').error(new ProgressEvent('error'));
    expect(page.error()).toContain('Unable to connect');
    http.expectNone(verificationApi + '/confirm');
    page.confirm();
    http.expectOne(verificationApi + '/confirm').flush(
      { errorCode: 'InvalidApplicationWorkEmailVerification', message: 'private details' },
      { status: 400, statusText: 'Bad Request' },
    );
    expect(page.error()).toContain('invalid, expired, already used, or unavailable');
    expect(page.error()).not.toContain('private details');
    page.confirm();
    http.expectNone(verificationApi + '/confirm');
  });

  it('cancels confirmation requests when another public link is opened in the same component', async () => {
    const { harness, page } = await openPublic();
    page.confirm();
    const old = http.expectOne(verificationApi + '/confirm');
    await harness.navigateByUrl(link.replace(applicationId, otherId), ConfirmApplicationWorkEmail);
    await harness.fixture.whenStable();
    expect(old.cancelled).toBe(true);
    expect(page.state()).toBe('ready');
    page.confirm();
    http.expectOne(`/api/v1/applications/${otherId}/work-email-verifications/confirm`).flush({
      applicationId: otherId, verified: true,
    });
    expect(page.state()).toBe('verified');
  });
});
