import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { PEOPLE_ROUTES } from '../people.routes';
import { ConfirmEmployeeWorkEmail } from './confirm-employee-work-email';
import { EmployeeMutations } from './employee-mutations';
import { EmployeeDetailsResponse } from './employee.models';
import { By } from '@angular/platform-browser';

describe('Employee mutation workflows', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const otherId = '22222222-2222-4222-8222-222222222222';
  const departmentId = '33333333-3333-4333-8333-333333333333';
  const archived = '44444444-4444-4444-8444-444444444444';
  const path = '/workspace/people/employees/';
  const detail = '/api/v1/employees/' + id;
  const confirmation = '/api/v1/employees/work-email-verifications/confirm';
  const token = 'Aa'.repeat(32);
  const profile = signal<UserProfile | null>(null);
  const employee: EmployeeDetailsResponse = {
    id, userId: otherId, departmentId, employeeNumber: 'E-1', fullName: 'Test Employee', department: 'Engineering',
    designation: 'Engineer', employmentType: 'FullTime', joiningDate: '2030-01-03',
    workEmail: 'old@example.test', workEmailVerifiedAtUtc: null, isActive: true, rowVersion: 'current-version',
  };
  const result = <T>(data: T) => ({ success: true, code: 'Success', message: '', data });
  let http: HttpTestingController;
  let harness: RouterTestingHarness;

  function signIn(role: AppRole) {
    profile.set({ role, userId: otherId, fullName: 'Test User', email: 'user@example.test',
      phoneNumber: null, emailConfirmed: true, isActive: true });
  }

  async function openEmployee() {
    await harness.navigateByUrl(path + id);
    http.expectOne({ method: 'GET', url: detail }).flush(result(employee));
    harness.detectChanges();
    return harness.routeDebugElement!.query(By.directive(EmployeeMutations))?.injector.get(EmployeeMutations);
  }

  function click(label: string) {
    const button = Array.from(harness.routeNativeElement!.querySelectorAll('button'))
      .find((element) => element.textContent?.trim() === label);
    if (!button) throw Error(`Missing ${label}`);
    button.click();
    harness.detectChanges();
  }

  async function openEditor() {
    const editor = await openEmployee();
    click('Edit employment information');
    http.expectOne((request) => request.url === '/api/v1/departments').flush({
      items: [
        { departmentId, name: 'Engineering', isArchived: false },
        { departmentId: archived, name: 'Archived Operations', isArchived: true },
      ], page: 1, pageSize: 100, totalCount: 2,
    });
    harness.detectChanges();
    return editor;
  }

  async function openLink(query = '?email=personal%40example.test&token=' + token) {
    const page = await harness.navigateByUrl('/verify-work-email' + query, ConfirmEmployeeWorkEmail);
    await harness.fixture.whenStable();
    harness.detectChanges();
    return page;
  }

  beforeEach(async () => {
    signIn('HRManager');
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptors([(request, next) =>
        next(request.clone({ setHeaders: { Authorization: 'Bearer test-session' } }))])),
      provideHttpClientTesting(),
      provideRouter([
        { path: 'workspace/people', children: PEOPLE_ROUTES },
        { path: 'verify-work-email', component: ConfirmEmployeeWorkEmail },
      ]),
      { provide: AuthService, useValue: { profile, isAuthenticated: () => !!profile() } },
    ] });
    http = TestBed.inject(HttpTestingController);
    harness = await RouterTestingHarness.create();
  });

  afterEach(() => http.verify());

  it('validates changes and confirmation, sends only edited fields, and refreshes detail and open history', async () => {
    const editor = await openEditor();
    expect(harness.routeNativeElement?.textContent).not.toContain('Archived Operations');
    expect(harness.routeNativeElement?.textContent).toContain('Internship');
    click('Show history');
    const history = () => http.expectOne((request) => request.url === detail + '/employment-history');
    const historyPage = result({ items: [], page: 1, pageSize: 20, totalCount: 0 });
    history().flush(historyPage);
    http.expectOne((request) => request.url === '/api/v1/departments').flush({
      items: [], page: 1, pageSize: 100, totalCount: 0,
    });
    editor.employment.patchValue({ confirmed: true, reason: '  ' });
    editor.save();
    editor.employment.patchValue({ reason: 'Correction' });
    editor.save();
    expect(editor.editError()).toContain('Change at least one');
    editor.employment.patchValue({ employmentType: 'Unsupported' });
    editor.save();
    editor.employment.patchValue({ departmentId: archived, employmentType: 'Contract' });
    editor.save();
    editor.employment.patchValue({ departmentId, confirmed: false });
    editor.save();
    http.expectNone({ method: 'PATCH', url: detail });
    editor.employment.patchValue({ confirmed: true, designation: ' Senior Engineer ' });
    click('Save employment changes');
    editor.save();
    const patch = http.expectOne({ method: 'PATCH', url: detail });
    expect(patch.request.body).toEqual({
      designation: 'Senior Engineer', employmentType: 'Contract', reason: 'Correction', rowVersion: 'current-version',
    });
    patch.flush(result({ ...employee, designation: 'Senior Engineer' }));
    harness.detectChanges();
    http.expectOne({ method: 'GET', url: detail }).flush(result({ ...employee, designation: 'Senior Engineer' }));
    harness.detectChanges();
    history().flush(historyPage);
    http.expectOne((request) => request.url === '/api/v1/departments').flush({
      items: [], page: 1, pageSize: 100, totalCount: 0,
    });
    expect(harness.routeNativeElement?.textContent).toContain('Employment information updated');
  });

  it('preserves the draft and blocks stale updates until explicit reload', async () => {
    const editor = await openEditor();
    editor.employment.patchValue({ designation: 'Principal Engineer', confirmed: true, reason: 'Promotion' });
    editor.save();
    http.expectOne({ method: 'PATCH', url: detail }).flush({ success: false, code: 'Conflict' },
      { status: 409, statusText: 'Conflict' });
    harness.detectChanges();
    expect(editor.employment.value.designation).toBe('Principal Engineer');
    editor.save();
    http.expectNone(detail);
    click('Reload before editing');
    http.expectOne({ method: 'GET', url: detail }).flush(result({ ...employee, rowVersion: 'new-version' }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Edit employment information');
    const refreshedEditor = harness.routeDebugElement!.query(By.directive(EmployeeMutations)).injector.get(EmployeeMutations);
    click('Edit employment information');
    http.expectOne((request) => request.url === '/api/v1/departments').flush({
      items: [{ departmentId, name: 'Engineering', isArchived: false }], page: 1, pageSize: 100, totalCount: 1,
    });
    refreshedEditor.employment.patchValue({ designation: 'Principal Engineer', confirmed: true, reason: 'Promotion' });
    refreshedEditor.save();
    const updated = http.expectOne({ method: 'PATCH', url: detail });
    expect(updated.request.body.rowVersion).toBe('new-version');
    updated.error(new ProgressEvent('error'));
    expect(refreshedEditor.editError()).toContain('Unable to connect');
    expect(refreshedEditor.employment.value.reason).toBe('Promotion');
    http.expectNone({ method: 'PATCH', url: detail });
  });

  it('validates work email and requires confirmation, queues only once and retains the displayed address', async () => {
    const editor = await openEmployee();
    const url = detail + '/work-email-verifications';
    editor.email.setValue({ workEmail: 'bad email', confirmed: true });
    editor.requestEmail();
    editor.email.setValue({ workEmail: ' new@example.test ', confirmed: false });
    editor.requestEmail();
    http.expectNone(url);
    editor.email.controls.confirmed.setValue(true);
    click('Request work email verification');
    editor.requestEmail();
    const request = http.expectOne({ method: 'POST', url });
    expect(request.request.body).toEqual({ workEmail: 'new@example.test' });
    expect(request.request.headers.has('Authorization')).toBe(true);
    request.flush(result({ verificationId: 'internal-id', expiresAtUtc: '2030-01-03T19:30:00Z' }));
    harness.detectChanges();
    const content = harness.routeNativeElement?.textContent;
    expect(content).toContain('backend queues email delivery');
    expect(content).toContain('4 Jan 2030');
    expect(content).toContain('old@example.test');
    expect(content).not.toContain('internal-id');
    http.expectNone(detail);
  });

  it('retains email input on rate limits and cancels outstanding work on employee changes', async () => {
    const editor = await openEmployee();
    editor.email.setValue({ workEmail: 'new@example.test', confirmed: true });
    editor.requestEmail();
    const url = detail + '/work-email-verifications';
    http.expectOne(url).flush({}, { status: 429, statusText: 'Too Many Requests' });
    expect(editor.emailError()).toContain('Too many requests');
    expect(editor.email.value.workEmail).toBe('new@example.test');
    http.expectNone(url);
    editor.requestEmail();
    const pending = http.expectOne(url);
    await harness.navigateByUrl(path + otherId);
    http.expectOne({ method: 'GET', url: '/api/v1/employees/' + otherId }).flush(result({ ...employee, id: otherId }));
    harness.detectChanges();
    expect(pending.cancelled).toBe(true);
    expect(harness.routeNativeElement?.textContent).not.toContain('Verification requested');
  });

  it.each(['CEO', 'Employee'] as const)('omits mutation controls and department reads for %s', async (role) => {
    signIn(role);
    expect(await openEmployee()).toBeUndefined();
    expect(harness.routeNativeElement?.textContent).not.toContain('Change work email');
    http.expectNone((request) => request.url === '/api/v1/departments');
  });

  it('scrubs the URL and waits for explicit anonymous confirmation with a true success envelope', async () => {
    profile.set(null);
    const page = await openLink();
    expect(TestBed.inject(Router).url).toBe('/verify-work-email');
    expect(harness.routeNativeElement?.textContent).not.toContain(token);
    expect(harness.routeNativeElement?.textContent).not.toContain('personal@example.test');
    http.expectNone(confirmation);
    click('Confirm Work Email');
    page.confirm();
    const request = http.expectOne({ method: 'POST', url: confirmation });
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.body).toEqual({ token });
    request.flush(result(false));
    expect(page.state()).toBe('ready');
    http.expectNone(confirmation);
    page.confirm();
    http.expectOne(confirmation).flush(result(true));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Your new work email is confirmed');
    expect(profile()).toBeNull();
  });

  it('rejects malformed links and treats used, invalid or expired links uniformly', async () => {
    const page = await openLink('?token=invalid');
    expect(page.state()).toBe('invalid');
    page.confirm();
    http.expectNone(confirmation);
    await openLink();
    page.confirm();
    http.expectOne(confirmation).flush({ success: false, code: 'ValidationError', message: 'private backend detail' },
      { status: 400, statusText: 'Bad Request' });
    expect(page.state()).toBe('invalid');
    expect(page.error()).not.toContain('private backend detail');
  });

  it('isolates pending confirmations when another link opens', async () => {
    const page = await openLink();
    page.confirm();
    const old = http.expectOne(confirmation);
    const nextToken = 'Bc'.repeat(32);
    await openLink('?token=' + nextToken);
    expect(old.cancelled).toBe(true);
    http.expectNone(confirmation);
    page.confirm();
    const request = http.expectOne(confirmation);
    expect(request.request.body).toEqual({ token: nextToken });
    request.flush(result(true));
  });

  it('reports rate limits and network errors without automatically retrying confirmation', async () => {
    const page = await openLink();
    page.confirm();
    http.expectOne(confirmation).flush({}, { status: 429, statusText: 'Too Many Requests' });
    expect(page.error()).toContain('Too many requests');
    http.expectNone(confirmation);
    page.confirm();
    http.expectOne(confirmation).error(new ProgressEvent('error'));
    expect(page.error()).toContain('Unable to connect');
    http.expectNone(confirmation);
  });
});
