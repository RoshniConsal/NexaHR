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
import { OfferList } from './offer-list';
import { OfferDetailsResponse, OfferListItem } from './offer.models';

@Component({ template: 'Access denied' })
class AccessDenied {}

describe('Offer screens', () => {
  const path = '/workspace/people/offers';
  const root = '/api/v1/offers';
  const offerId = '11111111-1111-4111-8111-111111111111';
  const nextId = '22222222-2222-4222-8222-222222222222';
  const applicationId = '33333333-3333-4333-8333-333333333333';
  const vacancyId = '44444444-4444-4444-8444-444444444444';
  const detailPath = `${path}/${offerId}`;
  const detailApi = `${root}/${offerId}`;
  const applicationApi = `/api/v1/applications/${applicationId}`;
  const item: OfferListItem = {
    offerId, applicationId, vacancyId, currentVersion: 2, position: 'Test engineer', employmentType: 'FullTime',
    proposedJoiningDate: '2030-03-15', status: 'Accepted',
    responseDeadlineUtc: '2030-03-10T19:30:00Z', issuedAtUtc: '2030-03-01T10:00:00Z',
    isResponseAllowed: false,
  };
  const details: OfferDetailsResponse = {
    ...item, version: 2, offerVersionId: '55555555-5555-4555-8555-555555555555',
    vacancyRevisionId: '66666666-6666-4666-8666-666666666666',
    terms: 'Current terms\n<img src=x onerror=alert(1)>', statusChangedAtUtc: '2030-03-02T19:30:00Z',
    rowVersion: 'opaque-version', response: {
      responseId: '77777777-7777-4777-8777-777777777777', version: 2, decision: 'Accept',
      acknowledgedTerms: true, acknowledgedAtUtc: '2030-03-02T19:30:00Z', respondedAtUtc: '2030-03-02T19:30:00Z',
    },
    versions: [
      { version: 1, status: 'Expired', issuedAtUtc: '2029-10-01T10:00:00Z',
        responseDeadlineUtc: '2029-10-10T22:15:00Z', statusChangedAtUtc: null },
      { version: 2, status: 'Accepted', issuedAtUtc: item.issuedAtUtc,
        responseDeadlineUtc: item.responseDeadlineUtc, statusChangedAtUtc: '2030-03-02T19:30:00Z' },
    ],
    history: [{ sequence: 1, action: 'Accepted', previousStatus: 'AwaitingResponse', newStatus: 'Accepted',
      createdAtUtc: '2030-03-02T19:30:00Z', actorUserId: 'hidden-actor', actorRole: 'Candidate',
      reason: 'Private lifecycle reason' }],
    hrDetails: {
      candidateUserId: '88888888-8888-4888-8888-888888888888', candidateName: 'Private candidate',
      issuedByUserId: '99999999-9999-4999-8999-999999999999', selectionReason: 'Private selection reason',
      candidateInterestConfirmation: 'Private interest confirmation',
      offerRowVersion: 'opaque-offer', applicationRowVersion: 'opaque-application',
    },
  };
  const profile = signal<UserProfile | null>(null);
  let http: HttpTestingController;

  function signIn(role: AppRole): void {
    profile.set({
      role, userId: 'test-user', fullName: 'Test User', email: 'test@example.test',
      phoneNumber: null, emailConfirmed: true, isActive: true,
    });
  }

  function expectList() {
    return http.expectOne((req) => req.url === root && req.method === 'GET');
  }

  function list(items: OfferListItem[] = [item], page = 1, pageSize = 20, totalCount = items.length) {
    return { items, page, pageSize, totalCount };
  }

  function click(harness: RouterTestingHarness, label: string): void {
    const element = Array.from(harness.routeNativeElement!.querySelectorAll<HTMLElement>('button, a'))
      .find((candidate) => candidate.textContent?.trim() === label);
    if (!element) throw Error(`Missing control ${label}`);
    element.click();
    harness.detectChanges();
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

  it('renders bare list data, preserves DateOnly and shows the Colombo deadline', async () => {
    const harness = await RouterTestingHarness.create(path);
    expect(harness.routeNativeElement?.textContent).toContain('Loading offers');
    expectList().flush(list());
    harness.detectChanges();
    const content = harness.routeNativeElement?.textContent;
    for (const text of ['Test engineer', 'Version 2', 'Accepted', '15 Mar 2030', '11 Mar 2030', '01:00']) {
      expect(content).toContain(text);
    }
    expect(harness.routeNativeElement?.querySelector('time[datetime="2030-03-15"]')).not.toBeNull();
  });

  it('shows empty results and supports refresh and safe retry after a network error', async () => {
    const harness = await RouterTestingHarness.create(path);
    expectList().flush(list([]));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No offers');
    click(harness, 'Refresh');
    expectList().error(new ProgressEvent('error'));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Unable to connect');
    click(harness, 'Try again');
    expectList().flush(list());
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(item.position);
  });

  it('passes Recruitment filters, resets page on form changes, paginates and clears filters', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(
      `${path}?applicationId=${applicationId}&vacancyId=${vacancyId}&page=3`, OfferList,
    );
    const initial = expectList();
    expect(initial.request.params.get('applicationId')).toBe(applicationId);
    expect(initial.request.params.get('vacancyId')).toBe(vacancyId);
    expect(initial.request.params.get('page')).toBe('3');
    initial.flush(list([], 3, 20, 41));
    harness.detectChanges();
    page.form.setValue({ status: 'Accepted', pageSize: 10 });
    click(harness, 'Apply filters');
    await harness.fixture.whenStable();
    const filtered = expectList();
    for (const [key, value] of Object.entries({ applicationId, vacancyId, status: 'Accepted', page: '1', pageSize: '10' })) {
      expect(filtered.request.params.get(key)).toBe(value);
    }
    filtered.flush(list([item], 1, 10, 11));
    harness.detectChanges();
    click(harness, 'Next');
    await harness.fixture.whenStable();
    const next = expectList();
    expect(next.request.params.get('page')).toBe('2');
    expect(next.request.params.get('status')).toBe('Accepted');
    next.flush(list([item], 2, 10, 11));
    harness.detectChanges();
    click(harness, 'Clear filters');
    await harness.fixture.whenStable();
    const cleared = expectList();
    expect(cleared.request.params.keys()).toEqual(['page', 'pageSize']);
    expect(cleared.request.params.get('page')).toBe('1');
    cleared.flush(list());
  });

  it('enforces backend pagination limits and ignores invalid filters', async () => {
    const harness = await RouterTestingHarness.create(path + '?page=30000000&pageSize=10&vacancyId=bad&status=bad');
    const valid = expectList();
    expect(valid.request.params.keys()).toEqual(['page', 'pageSize']);
    expect(valid.request.params.get('page')).toBe('30000000');
    valid.flush(list([], 30000000, 10, 0));
    await harness.navigateByUrl(path + '?page=30000000&pageSize=100', OfferList);
    const overflow = expectList();
    expect(overflow.request.params.get('page')).toBe('1');
    overflow.flush(list([], 1, 100, 0));
    await harness.navigateByUrl(path + '?pageSize=101', OfferList);
    const invalidSize = expectList();
    expect(invalidSize.request.params.get('pageSize')).toBe('20');
    invalidSize.flush(list());
  });

  it('cancels superseded list requests', async () => {
    const harness = await RouterTestingHarness.create(path);
    const old = expectList();
    await harness.navigateByUrl(path + '?status=Withdrawn', OfferList);
    const latest = expectList();
    expect(old.cancelled).toBe(true);
    expect(latest.request.params.get('status')).toBe('Withdrawn');
    latest.flush(list([{ ...item, status: 'Withdrawn' }]));
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('.status')?.textContent).toBe('Withdrawn');
  });

  it('navigates to details and back while preserving List filters and page, excluding version', async () => {
    const harness = await RouterTestingHarness.create(path + '?status=Accepted&page=2&pageSize=10');
    expectList().flush(list([item], 2, 10, 11));
    harness.detectChanges();
    click(harness, 'View details');
    await harness.fixture.whenStable();
    http.expectOne({ method: 'GET', url: detailApi }).flush(details);
    http.expectOne(applicationApi).flush({ applicationId, stage: 'OfferAccepted', rowVersion: 'opaque-application' });
    harness.detectChanges();
    click(harness, 'Version 1 · Historical');
    await harness.fixture.whenStable();
    http.expectOne(detailApi + '?version=1').flush({ ...details, version: 1, status: 'Expired' });
    harness.detectChanges();
    click(harness, 'Back to offers');
    await harness.fixture.whenStable();
    const request = expectList();
    expect(request.request.params.get('status')).toBe('Accepted');
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('pageSize')).toBe('10');
    expect(TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams['version']).toBeUndefined();
    request.flush(list([item], 2, 10, 11));
  });

  it('shows current and historical terms verbatim, including the selected version dates', async () => {
    const harness = await RouterTestingHarness.create(detailPath);
    expect(harness.routeNativeElement?.textContent).toContain('Loading offer details');
    http.expectOne({ method: 'GET', url: detailApi }).flush(details);
    http.expectOne(applicationApi).flush({ applicationId, stage: 'OfferAccepted', rowVersion: 'opaque-application' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Current offer version · Version 2');
    expect(harness.routeNativeElement?.textContent).toContain('Candidate response');
    expect(harness.routeNativeElement?.textContent).toContain('Private selection reason');
    expect(harness.routeNativeElement?.querySelector('.document p')?.textContent).toBe(details.terms);
    expect(harness.routeNativeElement?.querySelector('.document img')).toBeNull();

    click(harness, 'Version 1 · Historical');
    await harness.fixture.whenStable();
    expect(harness.routeNativeElement?.textContent).not.toContain('Private selection reason');
    http.expectOne({ method: 'GET', url: detailApi + '?version=1' }).flush({
      ...details, version: 1, status: 'Expired', proposedJoiningDate: '2029-10-15',
      responseDeadlineUtc: '2029-10-10T22:15:00Z', terms: 'Historical terms only',
      hrDetails: null, response: null, statusChangedAtUtc: null, history: [],
    });
    harness.detectChanges();
    const content = harness.routeNativeElement?.textContent;
    for (const value of ['Historical offer version · Version 1', '15 Oct 2029', '11 Oct 2029', '03:45', 'Historical terms only']) {
      expect(content).toContain(value);
    }
    expect(content).not.toContain('Current terms');
    expect(harness.routeNativeElement?.querySelector('#private-heading')).toBeNull();
  });

  it('cancels superseded version and offer reads and requests only the intended ID and version', async () => {
    const harness = await RouterTestingHarness.create(detailPath + '?version=1');
    const first = http.expectOne(detailApi + '?version=1');
    await harness.navigateByUrl(detailPath + '?version=2', OfferDetails);
    const second = http.expectOne(detailApi + '?version=2');
    expect(first.cancelled).toBe(true);
    await harness.navigateByUrl(`${path}/${nextId}?version=3`, OfferDetails);
    expect(second.cancelled).toBe(true);
    http.expectOne(`${root}/${nextId}?version=3`).flush({ ...details, offerId: nextId, hrDetails: null });
    http.expectNone(detailApi + '?version=3');
    http.expectNone(`${root}/${nextId}?version=2`);
  });

  for (const role of ['Candidate', 'Employee'] as const) {
    it(`hides private fields and mutation controls for ${role}`, async () => {
      signIn(role);
      const harness = await RouterTestingHarness.create(detailPath);
      http.expectOne(detailApi).flush(details);
      harness.detectChanges();
      const text = harness.routeNativeElement?.textContent;
      expect(text).toContain(item.position);
      expect(text).toContain('Offer accepted');
      for (const hidden of ['Private selection reason', 'Private interest confirmation', 'Private lifecycle reason',
        'Private candidate', 'hidden-actor', 'opaque-version']) {
        expect(text).not.toContain(hidden);
      }
      expect(Array.from(harness.routeNativeElement!.querySelectorAll('button'), (button) => button.textContent?.trim()))
        .toEqual(['Download Offer Document']);
      expect(harness.routeNativeElement?.textContent).not.toContain('Continue to employee activation');
      http.expectNone(applicationApi);
    });
  }

  it('links HR to activation only when the selected accepted version and application are current', async () => {
    const harness = await RouterTestingHarness.create(detailPath);
    http.expectOne(detailApi).flush(details);
    http.expectOne(applicationApi).flush({ applicationId, stage: 'OfferAccepted', rowVersion: 'opaque-application' });
    harness.detectChanges();
    const link = harness.routeNativeElement?.querySelector('a[href$="/activation"]');
    expect(link?.getAttribute('href')).toBe(`/workspace/people/applications/${applicationId}/activation`);

    await harness.navigateByUrl(detailPath + '?version=2', OfferDetails);
    http.expectOne(detailApi + '?version=2').flush(details);
    http.expectOne(applicationApi).flush({ applicationId, stage: 'Hired', rowVersion: 'opaque-application' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('a[href$="/activation"]')).toBeNull();
  });

  for (const [status, statusText, message] of [
    [400, 'Bad Request', 'The request is invalid'],
    [403, 'Forbidden', 'You do not have access'],
    [404, 'Not Found', 'Offer or version not found'],
    [409, 'Conflict', 'The offer data changed'],
    [500, 'Server Error', 'Offer information could not be loaded'],
  ] as const) {
    it(`renders a safe HTTP ${status} detail error and retries the exact version`, async () => {
      const harness = await RouterTestingHarness.create(detailPath + '?version=1');
      http.expectOne(detailApi + '?version=1').flush({ message: 'Private server error' }, { status, statusText });
      harness.detectChanges();
      expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain(message);
      expect(harness.routeNativeElement?.textContent).not.toContain('Private server error');
      click(harness, 'Try again');
      http.expectOne(detailApi + '?version=1').flush({ ...details, version: 1 });
    });
  }

  it('rejects an invalid exact version without falling back to the current offer', async () => {
    const harness = await RouterTestingHarness.create(detailPath + '?version=2147483648');
    expect(harness.routeNativeElement?.textContent).toContain('Invalid offer version');
    http.expectNone((req) => req.url.startsWith(root));
  });

  for (const url of [path, detailPath]) {
    it(`denies CEO access to ${url} before requesting data`, async () => {
      signIn('CEO');
      await RouterTestingHarness.create(url);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
      http.expectNone((req) => req.url.startsWith(root));
    });
  }
});
