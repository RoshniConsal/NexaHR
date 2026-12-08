import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';

import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { PEOPLE_ROUTES } from '../people.routes';
import { OfferDetails } from './offer-details';
import { offerDocumentFilename } from './offer-document';
import { OfferDetailsResponse, OfferResponseDecision, OfferResponseResult } from './offer.models';

@Component({ template: 'Access denied' })
class Denied {}

describe('Offer candidate response and document workflows', () => {
  const offerId = '11111111-1111-4111-8111-111111111111';
  const otherId = '22222222-2222-4222-8222-222222222222';
  const api = `/api/v1/offers/${offerId}`;
  const path = `/workspace/people/offers/${offerId}`;
  const profile = signal<UserProfile | null>(null);
  const details: OfferDetailsResponse = {
    offerId, offerVersionId: '33333333-3333-4333-8333-333333333333',
    applicationId: '44444444-4444-4444-8444-444444444444',
    vacancyId: '55555555-5555-4555-8555-555555555555',
    vacancyRevisionId: '66666666-6666-4666-8666-666666666666',
    currentVersion: 2, version: 2, rowVersion: 'version+/token=', position: 'Test engineer',
    employmentType: 'FullTime', proposedJoiningDate: '2099-02-10', terms: 'Exact version terms',
    responseDeadlineUtc: '2099-02-05T20:00:00Z', issuedAtUtc: '2020-01-01T00:00:00Z',
    status: 'AwaitingResponse', statusChangedAtUtc: null, isResponseAllowed: true, response: null,
    versions: [], history: [],
    hrDetails: {
      candidateUserId: '77777777-7777-4777-8777-777777777777', candidateName: 'Private candidate',
      issuedByUserId: '88888888-8888-4888-8888-888888888888', selectionReason: 'Private reason',
      candidateInterestConfirmation: 'Private interest', offerRowVersion: 'offer-token', applicationRowVersion: 'app-token',
    },
  };
  const contentType = 'text/plain; charset=utf-8';
  let http: HttpTestingController;

  function signIn(role: AppRole): void {
    profile.set({ role, userId: 'user', fullName: 'Test User', email: 'test@example.test',
      phoneNumber: null, isActive: true, emailConfirmed: true });
  }

  async function open(data: OfferDetailsResponse = details, version?: number) {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(path + (version ? '?version=' + version : ''), OfferDetails);
    http.expectOne({ method: 'GET', url: api + (version ? '?version=' + version : '') }).flush(data);
    harness.detectChanges();
    return { harness, page };
  }

  function click(harness: RouterTestingHarness, label: string): void {
    const control = Array.from(harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('button'))
      .find((element) => element.textContent?.trim() === label);
    if (!control) throw new Error(`Missing ${label}`);
    control.click();
    harness.detectChanges();
  }

  function receipt(decision: OfferResponseDecision): OfferResponseResult {
    const accepted = decision === 'Accept';
    return {
      offerId, version: 2, status: accepted ? 'Accepted' : 'Declined',
      applicationStage: accepted ? 'OfferAccepted' : 'OfferDeclined',
      response: {
        responseId: '99999999-9999-4999-8999-999999999999', version: 2, decision, acknowledgedTerms: true,
        respondedAtUtc: '2020-01-02T10:00:00Z', acknowledgedAtUtc: '2020-01-02T10:00:00Z',
      },
    };
  }

  function mockDownload() {
    const create = vi.fn(() => 'blob:test-offer');
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: revoke }));
    const clicks: { href: string; filename: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ href: this.href, filename: this.download });
    });
    return { create, revoke, clicks };
  }

  beforeEach(() => {
    signIn('Candidate');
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

  afterEach(() => {
    http.verify();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  for (const [decision, choice, confirmation] of [
    ['Accept', 'Accept Offer', 'Confirm acceptance'],
    ['Decline', 'Decline Offer', 'Confirm decline'],
  ] as const) {
    it(`requires acknowledgement and explicit ${decision} confirmation and refreshes the exact successful version`, async () => {
      const { harness, page } = await open();
      expect(harness.routeNativeElement?.textContent).toContain(details.terms);
      expect(harness.routeNativeElement?.textContent).not.toContain('Private reason');
      expect(harness.routeNativeElement?.querySelector('input[type="checkbox"]')?.getAttribute('checked')).toBeNull();
      expect(page.acknowledgement.controls.terms.value).toBe(false);
      click(harness, choice);
      expect(page.responseValidation()).toContain('Acknowledge');
      http.expectNone(api + '/responses');
      page.acknowledgement.controls.terms.setValue(true);
      click(harness, choice);
      http.expectNone(api + '/responses');
      click(harness, confirmation);
      page.submitResponse();
      page.submitResponse();
      const request = http.expectOne({ method: 'POST', url: api + '/responses' });
      expect(request.request.body).toEqual({
        version: 2, rowVersion: details.rowVersion, decision, acknowledgedTerms: true,
      });
      const result = receipt(decision);
      request.flush(result);
      http.expectOne({ method: 'GET', url: api + '?version=2' }).flush({
        ...details, status: result.status, response: result.response, isResponseAllowed: false,
      });
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).toContain(decision === 'Accept' ? 'Offer accepted.' : 'Offer declined.');
      expect(harness.routeNativeElement?.textContent).toContain(result.applicationStage);
      expect(harness.routeNativeElement?.textContent).toContain('Candidate response');
      expect(harness.routeNativeElement?.textContent).not.toContain('Accept Offer');
      expect(profile()?.role).toBe('Candidate');
      http.expectNone((req) => req.method === 'POST');
    });
  }

  for (const [name, record] of [
    ['historical', { ...details, version: 1 }],
    ['expired', { ...details, status: 'Expired' }],
    ['withdrawn', { ...details, status: 'Withdrawn' }],
    ['already responded', { ...details, response: receipt('Accept').response }],
    ['backend ineligible', { ...details, isResponseAllowed: false }],
  ] as const) {
    it(`hides response actions for a ${name} offer`, async () => {
      const { harness } = await open(record, record.version);
      expect(harness.routeNativeElement?.textContent).not.toContain('Accept Offer');
      expect(harness.routeNativeElement?.textContent).not.toContain('Decline Offer');
      http.expectNone(api + '/responses');
    });
  }

  for (const role of ['HRManager', 'Employee'] as const) {
    it(`excludes Candidate controls for ${role} and retains authorized download`, async () => {
      signIn(role);
      const { harness } = await open();
      expect(harness.routeNativeElement?.textContent).not.toContain('Accept Offer');
      expect(harness.routeNativeElement?.textContent).toContain('Download Offer Document');
      if (role === 'Employee') expect(harness.routeNativeElement?.textContent).not.toContain('Private interest');
    });
  }

  it('denies CEO access before details or documents are requested', async () => {
    signIn('CEO');
    await RouterTestingHarness.create(path);
    expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
    http.expectNone((req) => req.url.startsWith(api));
  });

  it('rechecks the deadline at submission and never posts a now-expired response', async () => {
    const { page } = await open();
    page.acknowledgement.controls.terms.setValue(true);
    page.chooseResponse('Accept');
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(details.responseDeadlineUtc));
    page.submitResponse();
    expect(page.responseValidation()).toContain('no longer available');
    http.expectNone(api + '/responses');
  });

  it('preserves confirmation after validation and network errors and requires renewed acknowledgement after conflict', async () => {
    const { page } = await open(details, 2);
    page.acknowledgement.controls.terms.setValue(true);
    page.chooseResponse('Decline');
    page.submitResponse();
    http.expectOne(api + '/responses').flush({ errors: { Version: ['private error'] } }, { status: 400, statusText: 'Bad Request' });
    expect(page.responseError()?.message).toContain('Check the form values');
    expect(page.responseError()?.message).not.toContain('private error');
    expect(page.decision()).toBe('Decline');
    expect(page.acknowledgement.controls.terms.value).toBe(true);
    http.expectNone(api + '/responses');

    page.submitResponse();
    http.expectOne(api + '/responses').error(new ProgressEvent('error'));
    expect(page.responseError()?.message).toContain('Unable to connect');
    expect(page.decision()).toBe('Decline');
    http.expectNone(api + '/responses');

    page.submitResponse();
    http.expectOne(api + '/responses').flush({ code: 'Conflict' }, { status: 409, statusText: 'Conflict' });
    page.submitResponse();
    http.expectNone(api + '/responses');
    page.reload();
    http.expectOne(api + '?version=2').flush({ ...details, rowVersion: 'refreshed', terms: 'Updated terms' });
    expect(page.acknowledgement.controls.terms.value).toBe(false);
    expect(page.decision()).toBeNull();
    page.chooseResponse('Decline');
    expect(page.responseValidation()).toContain('Acknowledge');
    http.expectNone(api + '/responses');
  });

  it('resets acknowledgement on version changes and ignores response results across route contexts', async () => {
    const { harness, page } = await open(details, 2);
    page.acknowledgement.controls.terms.setValue(true);
    await harness.navigateByUrl(path + '?version=1', OfferDetails);
    http.expectOne(api + '?version=1').flush({ ...details, version: 1 });
    expect(page.acknowledgement.controls.terms.value).toBe(false);

    await harness.navigateByUrl(path + '?version=2', OfferDetails);
    http.expectOne(api + '?version=2').flush(details);
    page.acknowledgement.controls.terms.setValue(true);
    page.chooseResponse('Accept');
    page.submitResponse();
    const pending = http.expectOne(api + '/responses');
    await harness.navigateByUrl(path.replace(offerId, otherId), OfferDetails);
    pending.flush(receipt('Accept'));
    http.expectOne(`/api/v1/offers/${otherId}`).flush({ ...details, offerId: otherId, hrDetails: null });
    expect(page.recordedResponse()).toBeNull();
    expect(page.success()).toBe('');
    expect(page.acknowledgement.controls.terms.value).toBe(false);
    http.expectNone(api + '?version=2');
  });

  it('downloads the exact selected UTF-8 attachment once and revokes the object URL', async () => {
    const { harness, page } = await open({ ...details, version: 1 }, 1);
    const download = mockDownload();
    click(harness, 'Download Offer Document');
    page.downloadDocument();
    const request = http.expectOne({ method: 'GET', url: api + '/document?version=1' });
    expect(request.request.responseType).toBe('blob');
    const blob = new Blob(['Issued terms – résumé'], { type: contentType });
    request.flush(blob, { headers: {
      'Content-Type': contentType,
      'Content-Disposition': "attachment; filename=plain.txt; filename*=UTF-8''Offer%20r%C3%A9sum%C3%A9.txt",
    } });
    expect(download.create).toHaveBeenCalledExactlyOnceWith(blob);
    expect(download.clicks).toEqual([{ href: 'blob:test-offer', filename: 'Offer résumé.txt' }]);
    expect(TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams['version']).toBe('1');
    expect(document.querySelector('a[href="blob:test-offer"]')).toBeNull();
    await vi.waitFor(() => expect(download.revoke).toHaveBeenCalledExactlyOnceWith('blob:test-offer'), { timeout: 2000 });
  });

  it('sanitizes supplied names and falls back for unsafe extensions and missing headers', () => {
    expect(offerDocumentFilename('attachment; filename="../../Offer:<unsafe>.txt"', 2)).toBe('Offer__unsafe_.txt');
    expect(offerDocumentFilename('attachment; filename="Offer.exe"', 2)).toBe('NexaHR-Offer-v2.txt');
    expect(offerDocumentFilename('attachment; filename="COM1.txt"', 2)).toBe('NexaHR-Offer-v2.txt');
    expect(offerDocumentFilename(null, 2)).toBe('NexaHR-Offer-v2.txt');
  });

  it('ignores filename-like text inside quoted attachment parameters', () => {
    expect(offerDocumentFilename('attachment; note="; filename=wrong.txt"; filename="issued.txt"', 2))
      .toBe('issued.txt');
  });

  it('restores keyboard focus to acknowledgement after returning from confirmation', async () => {
    const { harness, page } = await open();
    const checkbox = harness.routeNativeElement!.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    click(harness, 'Accept Offer');
    expect(document.activeElement).toBe(checkbox);
    page.acknowledgement.controls.terms.setValue(true);
    click(harness, 'Accept Offer');
    await harness.fixture.whenStable();
    expect(document.activeElement?.textContent).toContain('Confirm acceptance');
    click(harness, 'Back to response choices');
    expect(document.activeElement).toBe(checkbox);
    http.expectNone(api + '/responses');
  });

  it('handles Blob errors and rejects non-document success bodies without initiating download', async () => {
    const { page } = await open();
    const { create } = mockDownload();
    page.downloadDocument();
    http.expectOne(api + '/document?version=2').flush(
      new Blob(['{"message":"private"}'], { type: 'application/json' }),
      { status: 403, statusText: 'Forbidden' },
    );
    expect(page.downloadError()).toContain('do not have access');
    expect(page.downloadError()).not.toContain('private');
    page.downloadDocument();
    http.expectOne(api + '/document?version=2').flush(
      new Blob(['{"message":"private"}'], { type: 'application/json' }),
    );
    expect(page.downloadError()).toContain('could not be loaded');
    expect(create).not.toHaveBeenCalled();
    expect(page.downloading()).toBe(false);
  });

  it('cancels a pending document read when the selected version changes', async () => {
    const { harness, page } = await open(details, 2);
    const { create } = mockDownload();
    page.downloadDocument();
    const pending = http.expectOne(api + '/document?version=2');
    await harness.navigateByUrl(path + '?version=1', OfferDetails);
    expect(pending.cancelled).toBe(true);
    http.expectOne(api + '?version=1').flush({ ...details, version: 1 });
    expect(page.downloading()).toBe(false);
    expect(create).not.toHaveBeenCalled();
  });
});
