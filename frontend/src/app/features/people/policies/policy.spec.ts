import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeDetailsResponse } from '../employees/employee.models';
import { EmployeeOnboardingResponse, OnboardingTask } from '../onboarding/onboarding.models';
import { PolicyAcknowledgement } from './policy-acknowledgement';
import { PEOPLE_ROUTES } from '../people.routes';
import { PolicyApiService } from './policy-api.service';
import { PolicyManagement } from './policy-management';
import { PolicyList } from './policy-list';
import { PolicyDetails, PolicyDraft, PolicyListItem, PolicyVersion } from './policy.models';

@Component({ template: 'Denied' })
class Denied {}

describe('HR Policies', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const other = '22222222-2222-4222-8222-222222222222';
  const root = '/workspace/people/policies';
  const apiRoot = '/api/v1/policies';
  const detail = apiRoot + '/' + id;
  const timestamp = '2030-01-03T19:30:00Z';
  const draft: PolicyDraft = {
    title: 'Internal draft title', content: 'Private draft text', requiresAcknowledgement: true,
    visibleToEmployees: false, visibleToHr: true, visibleToCeo: false,
  };
  const historical: PolicyVersion = {
    policyId: id, version: 1, title: 'Previous handbook',
    content: '<img src=x onerror=alert(1)>\nHistorical terms',
    publishedAtUtc: timestamp, requiresAcknowledgement: true, isAcknowledged: true, acknowledgedAtUtc: timestamp,
  };
  const current: PolicyVersion = {
    ...historical, version: 2, title: 'Current handbook', content: 'Current terms',
    isAcknowledged: false, acknowledgedAtUtc: null,
  };
  const record: PolicyDetails = {
    id, currentPublishedVersion: 2, currentVersion: current, versions: [current, historical], draft,
    rowVersion: 'AAAAAAAAAAE=',
  };
  const item: PolicyListItem = {
    id, title: current.title, currentPublishedVersion: 2, requiresAcknowledgement: true,
    publishedAtUtc: timestamp, hasDraft: true, isAcknowledged: false,
  };
  const envelope = <T>(data: T) => ({ success: true, code: 'Success', message: '', data });
  const page = (items: readonly PolicyListItem[], page = 1, totalCount = items.length) =>
    envelope({ items, page, pageSize: 20, totalCount });

  const profile = signal<UserProfile | null>(null);
  let http: HttpTestingController;

  function signIn(role: AppRole) {
    profile.set({ role, userId: other, fullName: 'Test User', email: 'user@example.test',
      phoneNumber: null, emailConfirmed: true, isActive: true });
  }

  function listRequest() {
    return http.expectOne((req) => req.method === 'GET' && req.url === apiRoot);
  }

  function click(harness: RouterTestingHarness, label: string) {
    const button = Array.from(harness.routeNativeElement!.querySelectorAll('button'))
      .find((element) => element.textContent?.trim() === label);
    if (!button) throw Error(`Missing ${label}`);
    button.click();
    harness.detectChanges();
  }

  beforeEach(() => {
    signIn('HRManager');
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptors([(request, next) =>
        next(request.clone({ setHeaders: { Authorization: 'Bearer test-session' } }))])),
      provideHttpClientTesting(),
      provideRouter([
        { path: 'workspace/people', children: PEOPLE_ROUTES },
        { path: 'workspace/access-denied', component: Denied },
      ]),
      { provide: AuthService, useValue: { profile, isAuthenticated: () => !!profile() } },
    ] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.expectNone((request) => request.url.startsWith(apiRoot) && request.url.endsWith('/acknowledgements'));
    http.verify();
  });

  it('uses the exact search and pagination contract and preserves the list envelope', () => {
    const api = TestBed.inject(PolicyApiService);
    const expected = page([item], 2);
    api.list({ search: ' Handbook ', page: 2, pageSize: 20 }).subscribe((result) => expect(result).toEqual(expected));
    const request = listRequest();
    expect(request.request.params.keys().sort()).toEqual(['page', 'pageSize', 'search']);
    expect(request.request.params.get('search')).toBe('Handbook');
    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('pageSize')).toBe('20');
    expect(request.request.headers.has('Authorization')).toBe(true);
    request.flush(expected);
  });

  it('sends create, draft update and publication payloads with distinct row versions and envelopes', () => {
    const api = TestBed.inject(PolicyApiService);
    api.create(draft).subscribe((result) => expect(result).toEqual(envelope(record)));
    const create = http.expectOne({ method: 'POST', url: apiRoot });
    expect(create.request.body).toEqual(draft);
    create.flush(envelope(record));
    const update = { ...draft, rowVersion: 'AAAAAAAAAAE=' };
    api.updateDraft(id, update).subscribe((result) => expect(result).toEqual(envelope(record)));
    const patch = http.expectOne({ method: 'PUT', url: detail + '/draft' });
    expect(patch.request.body).toEqual(update);
    patch.flush(envelope(record));
    const token = { rowVersion: 'AAAAAAAAAAI=' };
    api.publish(id, token).subscribe((result) => expect(result).toEqual(envelope(current)));
    const publication = http.expectOne({ method: 'POST', url: detail + '/publications' });
    expect(publication.request.body).toEqual(token);
    publication.flush(envelope(current));
  });

  it('uses exact details and version GETs and a bodyless acknowledgement POST without retry', () => {
    const api = TestBed.inject(PolicyApiService);
    api.details(id).subscribe((result) => expect(result.data).toEqual(record));
    http.expectOne({ method: 'GET', url: detail }).flush(envelope(record));
    api.openVersion(id, 1).subscribe((result) => expect(result.data).toEqual(historical));
    const version = http.expectOne({ method: 'GET', url: detail + '/versions/1' });
    expect(version.request.params.keys()).toEqual([]);
    version.flush(envelope(historical));
    const url = detail + '/versions/1/acknowledgements';
    const returned = envelope({ policyId: id, version: 1, acknowledgedAtUtc: timestamp });
    api.acknowledge(id, 1).subscribe((result) => expect(result).toEqual(returned));
    const acknowledgement = http.expectOne({ method: 'POST', url });
    expect(acknowledgement.request.body).toBeNull();
    acknowledgement.flush(returned);
    api.acknowledge(id, 1).subscribe({ error: (failure) => expect(failure.error.code).toBe('Conflict') });
    http.expectOne({ method: 'POST', url }).flush(
      { success: false, code: 'Conflict', message: 'Open exact version', data: null },
      { status: 409, statusText: 'Conflict' },
    );
  });

  it('supports loading, search, pagination, cancellation, retry and empty states', async () => {
    const harness = await RouterTestingHarness.create();
    const list = await harness.navigateByUrl(root + '?search=Handbook', PolicyList);
    expect(harness.routeNativeElement?.textContent).toContain('Loading policies');
    const first = listRequest();
    expect(first.request.params.get('search')).toBe('Handbook');
    first.flush(page([item], 1, 25));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Draft available');
    click(harness, 'Next');
    await harness.fixture.whenStable();
    const pending = listRequest();
    expect(pending.request.params.get('page')).toBe('2');
    list.search.setValue('Emergency');
    click(harness, 'Search');
    await harness.fixture.whenStable();
    const search = listRequest();
    expect(pending.cancelled).toBe(true);
    expect(search.request.params.get('search')).toBe('Emergency');
    expect(search.request.params.get('page')).toBe('1');
    search.error(new ProgressEvent('network'));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Unable to connect');
    click(harness, 'Try again');
    listRequest().flush(page([]));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No policies match your search');
    click(harness, 'Clear search');
    await harness.fixture.whenStable();
    const cleared = listRequest();
    expect(cleared.request.params.has('search')).toBe(false);
    cleared.flush(page([]));
  });

  it('shows HR draft and publication history and preserves list filters on the exact historical route', async () => {
    const query = '?search=Handbook&page=2&pageSize=20';
    const harness = await RouterTestingHarness.create(root + '/' + id + query);
    http.expectOne(detail).flush(envelope(record));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(draft.content);
    expect(harness.routeNativeElement?.textContent).not.toContain(record.rowVersion);
    const versionLink = harness.routeNativeElement?.querySelector('a[href*="/versions/1"]')?.getAttribute('href');
    expect(versionLink).toBe(root + '/' + id + '/versions/1' + query);
    await harness.navigateByUrl(versionLink!);
    http.expectOne(detail + '/versions/1').flush(envelope(historical));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(historical.content);
    expect(harness.routeNativeElement?.textContent).not.toContain(current.content);
    expect(harness.routeNativeElement?.querySelector('img')).toBeNull();
    expect(harness.routeNativeElement?.textContent).toContain('4 Jan 2030');
    expect(harness.routeNativeElement?.querySelector('a')?.getAttribute('href')).toBe(root + query);
    http.expectNone((request) => request.method !== 'GET');
  });

  it.each(['Employee', 'CEO'] as const)('shows only published information for %s, even when a draft field is returned', async (role) => {
    signIn(role);
    const harness = await RouterTestingHarness.create(root);
    const unpublished = { ...item, id: other, title: draft.title, currentPublishedVersion: null };
    listRequest().flush(page([item, unpublished]));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(current.title);
    expect(harness.routeNativeElement?.textContent).not.toContain(draft.title);
    expect(harness.routeNativeElement?.textContent).not.toContain('Draft available');
    await harness.navigateByUrl(root + '/' + id);
    http.expectOne(detail).flush(envelope(record));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(current.content);
    expect(harness.routeNativeElement?.textContent).not.toContain(draft.content);
    expect(harness.routeNativeElement?.textContent).not.toContain(record.rowVersion);
  });

  it('allows Employee historical access directly without requiring current details and cancels stale version requests', async () => {
    signIn('Employee');
    const harness = await RouterTestingHarness.create(root + '/' + id + '/versions/1');
    const pending = http.expectOne(detail + '/versions/1');
    await harness.navigateByUrl(root + '/' + id + '/versions/2');
    expect(pending.cancelled).toBe(true);
    http.expectOne(detail + '/versions/2').flush(envelope(historical));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain(historical.content);
    expect(harness.routeNativeElement?.textContent).toContain('could not be loaded');
    click(harness, 'Try again');
    http.expectOne(detail + '/versions/2').flush(
      { success: false, code: 'NotFound', message: 'Private backend detail' },
      { status: 404, statusText: 'Not Found' },
    );
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('published version is unavailable');
    expect(harness.routeNativeElement?.textContent).not.toContain('Private backend detail');
    http.expectNone(detail);
  });

  it('rejects malformed policy IDs and non-Int32 or non-positive version numbers before a request', async () => {
    const harness = await RouterTestingHarness.create();
    for (const suffix of ['/bad-id', '/' + id + '/versions/0', '/' + id + '/versions/-1',
      '/' + id + '/versions/1.2', '/' + id + '/versions/2147483648']) {
      await harness.navigateByUrl(root + suffix);
      expect(harness.routeNativeElement?.textContent).toContain('This policy link is invalid');
    }
    http.expectNone((request) => request.url.startsWith(apiRoot));
  });

  it('denies Candidate access to list, details and exact versions', async () => {
    signIn('Candidate');
    const harness = await RouterTestingHarness.create();
    for (const url of [root, root + '/' + id, root + '/' + id + '/versions/1']) {
      await harness.navigateByUrl(url);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
    }
    http.expectNone((request) => request.url.startsWith(apiRoot));
  });

  it('validates draft text and both audience rules, then creates one unpublished draft and opens its returned ID', async () => {
    const harness = await RouterTestingHarness.create();
    const editor = await harness.navigateByUrl(root + '/new?search=Handbook', PolicyManagement);
    editor.form.patchValue({ title: '  ', content: '  ' });
    click(harness, 'Save draft');
    expect(harness.routeNativeElement?.textContent).toContain('Enter a title of 1–200 characters');
    expect(harness.routeNativeElement?.textContent).toContain('Enter content of 1–50,000 characters');
    editor.form.patchValue({ title: 'a'.repeat(201), content: 'b'.repeat(50001) });
    editor.save();
    editor.form.setValue({ ...draft, visibleToEmployees: false, visibleToHr: false, visibleToCeo: false });
    editor.save();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Select at least one audience');
    editor.form.controls.visibleToCeo.setValue(true);
    editor.save();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Select Employees or HR managers');
    http.expectNone((req) => req.method !== 'GET');
    editor.form.setValue({ ...draft, title: ' Internal draft title ', content: '\nPrivate draft text  ' });
    click(harness, 'Save draft');
    editor.save();
    const save = http.expectOne({ method: 'POST', url: apiRoot });
    expect(save.request.body).toEqual(draft);
    const created: PolicyDetails = { ...record, id: other, currentVersion: null, currentPublishedVersion: null, versions: [] };
    save.flush(envelope(created));
    await harness.fixture.whenStable();
    http.expectOne({ method: 'GET', url: apiRoot + '/' + other }).flush(envelope(created));
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toContain(root + '/' + other + '?search=Handbook');
    expect(harness.routeNativeElement?.textContent).toContain('This policy has no published version.');
    http.expectNone((req) => req.method !== 'GET');
  });

  it('keeps a lost creation response blocked and offers a real title search to reconcile', async () => {
    const harness = await RouterTestingHarness.create();
    const editor = await harness.navigateByUrl(root + '/new', PolicyManagement);
    editor.form.setValue(draft);
    editor.save();
    http.expectOne({ method: 'POST', url: apiRoot }).flush(null);
    harness.detectChanges();
    expect(document.activeElement?.textContent).toContain('The result could not be confirmed');
    expect(editor.form.controls.content.value).toBe(draft.content);
    editor.save();
    http.expectNone({ method: 'POST', url: apiRoot });
    const recovery = harness.routeNativeElement?.querySelector('a[href*="search="]')?.getAttribute('href');
    expect(recovery).toContain('search=Internal%20draft%20title');
    await harness.navigateByUrl(recovery!);
    const search = listRequest();
    expect(search.request.params.get('search')).toBe(draft.title);
    search.flush(page([item]));
  });

  it('edits the draft with the current token, keeps validation input, and requires reload after a conflict', async () => {
    const harness = await RouterTestingHarness.create();
    const editor = await harness.navigateByUrl(root + '/' + id + '/draft', PolicyManagement);
    http.expectOne(detail).flush(envelope(record));
    harness.detectChanges();
    expect(editor.form.getRawValue()).toEqual(draft);
    expect(harness.routeNativeElement?.textContent).toContain('Current published version 2');
    editor.form.controls.content.setValue('Updated draft content');
    editor.save();
    const update = () => http.expectOne({ method: 'PUT', url: detail + '/draft' });
    const first = update();
    expect(first.request.body).toEqual({ ...draft, content: 'Updated draft content', rowVersion: record.rowVersion });
    first.flush({}, { status: 400, statusText: 'Bad Request' });
    expect(editor.form.controls.content.value).toBe('Updated draft content');
    editor.save();
    update().flush({}, { status: 409, statusText: 'Conflict' });
    editor.save();
    http.expectNone({ method: 'PUT', url: detail + '/draft' });
    harness.detectChanges();
    click(harness, 'Reload policy');
    const fresh = { ...record, rowVersion: 'AAAAAAAAAAI=' };
    http.expectOne(detail).flush(envelope(fresh));
    editor.form.controls.content.setValue('Reviewed replacement');
    editor.save();
    const reviewed = update();
    expect(reviewed.request.body.rowVersion).toBe(fresh.rowVersion);
    const saved = { ...fresh, draft: { ...draft, content: 'Reviewed replacement' } };
    reviewed.flush(envelope(saved));
    await harness.fixture.whenStable();
    http.expectOne(detail).flush(envelope(saved));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Current terms');
    expect(harness.routeNativeElement?.textContent).toContain('Reviewed replacement');
  });

  it('lets HR start a new draft from published content and requires explicit audience selection', async () => {
    const harness = await RouterTestingHarness.create();
    const editor = await harness.navigateByUrl(root + '/' + id + '/draft', PolicyManagement);
    http.expectOne(detail).flush(envelope({ ...record, draft: null }));
    harness.detectChanges();
    expect(editor.form.controls.content.value).toBe(current.content);
    expect(editor.form.controls.visibleToEmployees.value).toBe(false);
    expect(editor.form.controls.visibleToHr.value).toBe(false);
    expect(editor.form.controls.visibleToCeo.value).toBe(false);
    editor.save();
    http.expectNone({ method: 'PUT', url: detail + '/draft' });
  });

  it('requires explicit publication review and confirmation, then reloads version history using the backend version', async () => {
    const harness = await RouterTestingHarness.create();
    const publisher = await harness.navigateByUrl(root + '/' + id + '/publish', PolicyManagement);
    http.expectOne(detail).flush(envelope({ ...record, draft: { ...draft, visibleToEmployees: true } }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('eligible employees with pending onboarding');
    publisher.publish();
    http.expectNone({ method: 'POST', url: detail + '/publications' });
    click(harness, 'Review publication');
    expect(document.activeElement?.textContent).toContain('Confirm publication');
    click(harness, 'Cancel review');
    expect(document.activeElement?.textContent).toContain('Review publication');
    click(harness, 'Review publication');
    click(harness, 'Publish policy');
    http.expectNone({ method: 'POST', url: detail + '/publications' });
    publisher.confirmed.setValue(true);
    click(harness, 'Publish policy');
    publisher.publish();
    const publication = http.expectOne({ method: 'POST', url: detail + '/publications' });
    expect(publication.request.body).toEqual({ rowVersion: record.rowVersion });
    const version = { ...current, version: 3, title: draft.title, content: draft.content };
    publication.flush(envelope(version));
    harness.detectChanges();
    expect(document.activeElement?.textContent).toContain('Version 3 published');
    http.expectOne(detail).flush(envelope({ ...record, currentPublishedVersion: 3, currentVersion: version,
      versions: [version, ...record.versions], draft: null, rowVersion: 'AAAAAAAAAAI=' }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Version 1 · Previous handbook');
    expect(harness.routeNativeElement?.querySelector('a[href^="' + root + '/' + id + '/versions/3"]')?.textContent)
      .toContain('Open published version 3');
  });

  it('reconciles uncertain publication against fresh details and never automatically publishes again', async () => {
    const harness = await RouterTestingHarness.create();
    const publisher = await harness.navigateByUrl(root + '/' + id + '/publish', PolicyManagement);
    http.expectOne(detail).flush(envelope(record));
    publisher.openReview();
    publisher.confirmed.setValue(true);
    publisher.publish();
    const write = { method: 'POST', url: detail + '/publications' };
    http.expectOne(write).error(new ProgressEvent('network'));
    publisher.publish();
    http.expectNone(write);
    harness.detectChanges();
    click(harness, 'Reload policy');
    const published = { ...current, version: 3, title: draft.title };
    http.expectOne(detail).flush(envelope({ ...record, draft: null, currentVersion: published,
      currentPublishedVersion: 3, versions: [published, ...record.versions] }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Current published version 3');
    expect(harness.routeNativeElement?.textContent).toContain('No unpublished draft is available');
    expect(harness.routeNativeElement?.textContent).not.toContain('Review publication');
    http.expectNone(write);
  });

  it('cancels a pending write on a policy context change and refuses to submit after loss of HR access', async () => {
    const harness = await RouterTestingHarness.create();
    const editor = await harness.navigateByUrl(root + '/' + id + '/draft', PolicyManagement);
    http.expectOne(detail).flush(envelope(record));
    editor.save();
    const pending = http.expectOne({ method: 'PUT', url: detail + '/draft' });
    await harness.navigateByUrl(root + '/' + other + '/draft');
    expect(pending.cancelled).toBe(true);
    http.expectOne(apiRoot + '/' + other).flush(envelope({ ...record, id: other }));
    expect(editor.busy()).toBe(false);
    signIn('CEO');
    editor.save();
    http.expectNone((req) => req.method !== 'GET');
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('textarea')).toBeNull();
  });

  it.each(['CEO', 'Employee', 'Candidate'] as const)('denies management routes to %s', async (role) => {
    signIn(role);
    const harness = await RouterTestingHarness.create();
    for (const path of ['/new', '/' + id + '/draft', '/' + id + '/publish']) {
      await harness.navigateByUrl(root + path);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
    }
    http.expectNone((req) => req.url.startsWith(apiRoot));
  });


  const exact = root + '/' + id + '/versions/1';
  const versionApi = detail + '/versions/1';
  const acknowledgementApi = versionApi + '/acknowledgements';
  const unacknowledged = { ...historical, isAcknowledged: false, acknowledgedAtUtc: null };
  const receipt = envelope({ policyId: id, version: 1, acknowledgedAtUtc: timestamp });

  function reviewAcknowledgement(harness: RouterTestingHarness, label = 'Review acknowledgement') {
    click(harness, label);
    return harness.routeDebugElement!.query(By.directive(PolicyAcknowledgement)).injector.get(PolicyAcknowledgement);
  }

  it.each(['HRManager', 'Employee'] as const)('opens the exact historical version first and submits only after explicit confirmation for %s', async (role) => {
    signIn(role);
    const harness = await RouterTestingHarness.create(exact);
    expect(harness.routeNativeElement?.textContent).not.toContain('Review acknowledgement');
    http.expectNone(acknowledgementApi);
    http.expectOne({ method: 'GET', url: versionApi }).flush(envelope(unacknowledged));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Historical terms');
    const control = reviewAcknowledgement(harness);
    expect(document.activeElement?.textContent).toContain('Confirm acknowledgement of version 1');
    click(harness, 'Confirm acknowledgement');
    http.expectNone(acknowledgementApi);
    click(harness, 'Cancel review');
    expect(document.activeElement?.textContent).toContain('Review acknowledgement');
    click(harness, 'Review acknowledgement');
    control.confirmed.setValue(true);
    click(harness, 'Confirm acknowledgement');
    control.submit();
    const request = http.expectOne({ method: 'POST', url: acknowledgementApi });
    expect(request.request.body).toBeNull();
    request.flush(receipt);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Acknowledgement confirmed by the policy record');
    http.expectOne({ method: 'GET', url: versionApi }).flush(envelope(historical));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Acknowledgement confirmed by the policy record');
    expect(harness.routeNativeElement?.textContent).toContain('Acknowledged');
    expect(harness.routeNativeElement?.textContent).not.toContain('Review acknowledgement');
    http.expectNone(detail + '/versions/2');
  });

  it('withholds acknowledgement from CEO, versions without a requirement and already acknowledged direct visits', async () => {
    signIn('CEO');
    const harness = await RouterTestingHarness.create(exact);
    http.expectOne(versionApi).flush(envelope(unacknowledged));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Review acknowledgement');
    signIn('Employee');
    harness.detectChanges();
    await harness.fixture.whenStable();
    http.expectOne(versionApi).flush(envelope({ ...unacknowledged, requiresAcknowledgement: false }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Review acknowledgement');
    await harness.navigateByUrl(root + '/' + id + '/versions/2');
    http.expectOne(detail + '/versions/2').flush(envelope({ ...historical, version: 2 }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Review acknowledgement');
  });

  it.each([403, 409, 500])('requires reopening the exact version after HTTP %s and reconciles without retrying POST', async (status) => {
    const harness = await RouterTestingHarness.create(exact);
    http.expectOne(versionApi).flush(envelope(unacknowledged));
    harness.detectChanges();
    const control = reviewAcknowledgement(harness);
    control.confirmed.setValue(true);
    control.submit();
    http.expectOne(acknowledgementApi).flush({}, { status, statusText: 'Failure' });
    control.submit();
    http.expectNone(acknowledgementApi);
    harness.detectChanges();
    click(harness, 'Reopen exact version');
    http.expectOne({ method: 'GET', url: versionApi }).flush(envelope(status === 500 ? historical : unacknowledged));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Confirm acknowledgement of version');
    http.expectNone(acknowledgementApi);
  });

  it('blocks a second POST after a valid receipt while the exact-version read still shows it unacknowledged', async () => {
    const harness = await RouterTestingHarness.create(exact);
    http.expectOne(versionApi).flush(envelope(unacknowledged));
    harness.detectChanges();
    const control = reviewAcknowledgement(harness);
    control.confirmed.setValue(true);
    control.submit();
    http.expectOne({ method: 'POST', url: acknowledgementApi }).flush(receipt);
    http.expectOne(versionApi).flush(envelope(unacknowledged));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Review acknowledgement');
    expect(harness.routeNativeElement?.textContent).not.toContain('Acknowledgement confirmed by the policy record');
    click(harness, 'Refresh acknowledgement status');
    http.expectOne({ method: 'GET', url: versionApi }).flush(envelope(historical));
    harness.detectChanges();
    expect(document.activeElement?.textContent).toContain('Acknowledgement confirmed by the policy record');
    http.expectNone(acknowledgementApi);
  });

  it('treats an unreadable acknowledgement receipt as ambiguous and reloads authoritative status', async () => {
    const harness = await RouterTestingHarness.create(exact);
    http.expectOne(versionApi).flush(envelope(unacknowledged));
    harness.detectChanges();
    const control = reviewAcknowledgement(harness);
    control.confirmed.setValue(true);
    control.submit();
    http.expectOne(acknowledgementApi).flush(null);
    harness.detectChanges();
    expect(document.activeElement?.textContent).toContain('The result could not be confirmed');
    click(harness, 'Reopen exact version');
    http.expectOne(versionApi).flush(envelope(historical));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Acknowledged');
    expect(harness.routeNativeElement?.textContent).not.toContain('Review acknowledgement');
  });

  it('blocks a previously opened review immediately after the role changes', async () => {
    const harness = await RouterTestingHarness.create(exact);
    http.expectOne(versionApi).flush(envelope(unacknowledged));
    harness.detectChanges();
    const control = reviewAcknowledgement(harness);
    control.confirmed.setValue(true);
    signIn('CEO');
    control.submit();
    http.expectNone(acknowledgementApi);
    harness.detectChanges();
    await harness.fixture.whenStable();
    http.expectOne(versionApi).flush(envelope(unacknowledged));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Review acknowledgement');
  });

  it('ignores forged return query parameters and cancels a pending acknowledgement when the version changes', async () => {
    signIn('Employee');
    const harness = await RouterTestingHarness.create(exact + '?returnUrl=https://example.test/&employeeId=' + other);
    http.expectOne(versionApi).flush(envelope(unacknowledged));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Back to onboarding');
    const control = reviewAcknowledgement(harness);
    control.confirmed.setValue(true);
    control.submit();
    const pending = http.expectOne(acknowledgementApi);
    await harness.navigateByUrl(root + '/' + id + '/versions/2');
    expect(pending.cancelled).toBe(true);
    http.expectOne(detail + '/versions/2').flush(envelope(current));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Acknowledgement confirmed by the policy record');
  });

  const employeeId = '33333333-3333-4333-8333-333333333333';
  const taskId = '44444444-4444-4444-8444-444444444444';
  const checklistUrl = '/workspace/people/employees/' + employeeId + '/onboarding';
  const checklistApi = '/api/v1/employees/' + employeeId + '/onboarding';
  const onboardingListUrl = '/workspace/people/onboarding';
  const onboardingListApi = '/api/v1/onboarding';
  const employee: EmployeeDetailsResponse = {
    id: employeeId, userId: other, employeeNumber: 'EMP-25', fullName: 'Test Employee', departmentId: taskId,
    department: 'People', joiningDate: '2030-01-03', designation: 'Associate', employmentType: 'FullTime',
    isActive: true, workEmail: null, workEmailVerifiedAtUtc: null, rowVersion: 'AAAAAAAAAAE=',
  };
  const task: OnboardingTask = {
    taskId, employeeId, activationId: taskId, taskKey: 'policy', taskVersion: 1,
    taskType: 'PolicyAcknowledgement', title: 'Acknowledge handbook', description: 'Read the handbook.',
    ownerRole: 'Employee', assignedUserId: other, dueDate: '2030-01-03', status: 'Pending', createdAtUtc: timestamp,
    completedByUserId: null, completedAtUtc: null, completionNote: null, policyId: id, policyVersionId: other,
    policyVersion: 1, policyAcknowledgementId: null, policyAcknowledgedAtUtc: null, canComplete: true,
    canAcknowledgePolicy: true, policyVersionUrl: 'https://example.test/unsafe',
    policyAcknowledgementUrl: 'https://example.test/untrusted', rowVersion: 'AAAAAAAAAAI=',
  };
  const progress = { totalTasks: 1, completedTasks: 0, pendingTasks: 1, overdueTasks: 0,
    completionPercentage: 0, isComplete: false };
  const checklist: EmployeeOnboardingResponse = {
    employeeId, employeeNumber: employee.employeeNumber, fullName: employee.fullName, departmentId: taskId,
    joiningDate: employee.joiningDate, progress, tasks: [task],
  };

  function flushEmployeeLookup() {
    http.expectOne((request) => request.url === '/api/v1/employees')
      .flush(envelope({ items: [employee], page: 1, pageSize: 20, totalCount: 1 }));
  }

  async function follow(harness: RouterTestingHarness, label: string) {
    const link = Array.from(harness.routeNativeElement!.querySelectorAll('a'))
      .find((element) => element.textContent?.trim() === label);
    if (!link) throw Error(`Missing ${label}`);
    const href = link.getAttribute('href');
    link.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe(href);
  }

  it.each([true, false])('returns to the authorized onboarding origin and reads backend task progress (checklist=%s)', async (individual) => {
    signIn('Employee');
    const harness = await RouterTestingHarness.create(individual ? checklistUrl : onboardingListUrl);
    flushEmployeeLookup();
    const flushTasks = (completed: boolean) => {
      const actualTask = completed ? { ...task, status: 'Completed', canAcknowledgePolicy: false } : task;
      const actualProgress = completed ? { ...progress, completedTasks: 1, pendingTasks: 0,
        completionPercentage: 100, isComplete: true } : progress;
      if (individual) {
        http.expectOne(checklistApi).flush({ ...checklist, progress: actualProgress, tasks: [actualTask] });
      } else {
        http.expectOne((request) => request.url === onboardingListApi).flush({
          items: [actualTask], progress: actualProgress, page: 1, pageSize: 20, totalCount: 1,
        });
      }
      harness.detectChanges();
    };
    flushTasks(false);
    expect(harness.routeNativeElement?.textContent).toContain('0 of 1 tasks completed');
    expect(harness.routeNativeElement?.textContent).not.toContain('Review completion');
    expect(harness.routeNativeElement?.querySelector('a[href*="example.test"]')).toBeNull();
    await follow(harness, 'Open policy version 1');
    expect(TestBed.inject(Router).url).toBe(exact);
    http.expectOne(versionApi).flush(envelope(individual ? historical : unacknowledged));
    harness.detectChanges();
    const control = reviewAcknowledgement(harness, individual ? 'Review onboarding acknowledgement' : 'Review acknowledgement');
    control.confirmed.setValue(true);
    control.submit();
    http.expectOne({ method: 'POST', url: acknowledgementApi }).flush(receipt);
    http.expectOne(versionApi).flush(envelope(historical));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Review onboarding acknowledgement');
    await follow(harness, 'Back to onboarding');
    expect(TestBed.inject(Router).url).toBe((individual ? checklistUrl : onboardingListUrl) + '#onboarding-task-' + taskId);
    expect(harness.routeNativeElement?.textContent).not.toContain('1 of 1 tasks completed');
    flushEmployeeLookup();
    flushTasks(true);
    expect(harness.routeNativeElement?.textContent).toContain('1 of 1 tasks completed');
    http.expectNone((request) => request.url.includes('/onboarding-tasks/'));
  });

  it('withholds onboarding links when policy ID, version pairing, assignment or capability are invalid', async () => {
    signIn('Employee');
    const harness = await RouterTestingHarness.create(checklistUrl);
    flushEmployeeLookup();
    const invalid = [
      { policyId: 'invalid' }, { taskVersion: 2 }, { policyVersion: 2147483648 },
      { assignedUserId: id }, { canAcknowledgePolicy: false }, { status: 'Completed' as const },
    ];
    http.expectOne(checklistApi).flush({ ...checklist,
      tasks: invalid.map((changes, index) => ({ ...task, ...changes, taskId: taskId.slice(0, -1) + index })),
    });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Open policy version');
    expect(harness.routeNativeElement?.textContent).not.toContain('Review completion');
  });

});
