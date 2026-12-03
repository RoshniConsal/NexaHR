import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Subject } from 'rxjs';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeDetailsResponse } from '../employees/employee.models';
import { PEOPLE_ROUTES } from '../people.routes';
import { OnboardingApiService } from './onboarding-api.service';
import { By } from '@angular/platform-browser';
import { TaskCompletion } from './task-completion';
import { OnboardingList } from './onboarding-list';
import { EmployeeOnboardingResponse, OnboardingCompletionResponse, OnboardingPage, OnboardingTask } from './onboarding.models';

@Component({ template: 'Denied' })
class Denied {}

describe('Onboarding contracts and read screens', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const departmentId = '33333333-3333-4333-8333-333333333333';
  const taskId = '44444444-4444-4444-8444-444444444444';
  const activationId = '55555555-5555-4555-8555-555555555555';
  const root = '/workspace/people/onboarding';
  const individual = '/workspace/people/employees/' + id + '/onboarding';
  const apiList = '/api/v1/onboarding';
  const apiEmployee = '/api/v1/employees/' + id;
  const apiChecklist = apiEmployee + '/onboarding';
  const completion = '/api/v1/onboarding-tasks/' + taskId + '/completion';
  const progress = { totalTasks: 8, completedTasks: 3, pendingTasks: 5, overdueTasks: 2, completionPercentage: 37.5, isComplete: false };
  const task: OnboardingTask = {
    taskId, employeeId: id, activationId, taskKey: 'equipment-provision', taskVersion: 1,
    taskType: 'EquipmentProvision', title: 'Provide employee equipment', description: 'Confirm the equipment arrived.',
    ownerRole: 'HRManager', assignedUserId: null, dueDate: '2030-01-03', status: 'Completed',
    createdAtUtc: '2030-01-01T00:00:00Z', completedByUserId: userId, completedAtUtc: '2030-01-03T19:30:00Z',
    completionNote: 'Private HR note', policyId: null, policyVersionId: null, policyVersion: null,
    policyAcknowledgementId: null, policyAcknowledgedAtUtc: null, policyVersionUrl: null,
    policyAcknowledgementUrl: null, canComplete: false, canAcknowledgePolicy: false, rowVersion: 'AAAAAAAAAAE=',
  };
  const page: OnboardingPage = { items: [task], progress, page: 1, pageSize: 20, totalCount: 21 };
  const checklist: EmployeeOnboardingResponse = {
    employeeId: id, employeeNumber: 'EMP-25', fullName: 'Test Employee', departmentId,
    joiningDate: '2030-01-03', progress, tasks: [task],
  };
  const employee: EmployeeDetailsResponse = {
    id, userId, employeeNumber: 'EMP-25', fullName: 'Test Employee', departmentId, department: 'Engineering',
    joiningDate: '2030-01-03', designation: 'Engineer', employmentType: 'FullTime',
    isActive: true, workEmail: null, workEmailVerifiedAtUtc: null, rowVersion: '',
  };

  const profile = signal<UserProfile | null>(null);
  let http: HttpTestingController;
  const envelope = <T>(data: T) => ({ success: true, code: 'Success', message: '', data });
  const directory = envelope({ items: [employee], page: 1, pageSize: 20, totalCount: 1 });

  function signIn(role: AppRole) {
    profile.set({ role, userId, fullName: 'Test User', email: 'user@example.test',
      phoneNumber: null, emailConfirmed: true, isActive: true });
  }

  function listRequest() {
    return http.expectOne((request) => request.method === 'GET' && request.url === apiList);
  }

  function employeeLookup(employeeScope = false) {
    const request = http.expectOne((req) => req.url === '/api/v1/employees');
    if (employeeScope) expect(request.request.params.get('isActive')).toBe('true');
    request.flush(directory);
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

  afterEach(() => http.verify());

  const pending: OnboardingTask = {
    ...task, status: 'Pending', canComplete: true, completedAtUtc: null, completedByUserId: null,
    completionNote: null, taskVersion: 3, rowVersion: 'AAAAAAAAAAI=',
  };

  async function openChecklist(tasks = [pending]) {
    const harness = await RouterTestingHarness.create(individual);
    if (profile()?.role === 'Employee') employeeLookup(true);
    http.expectOne(apiChecklist).flush({ ...checklist, tasks });
    harness.detectChanges();
    return harness;
  }

  function openReview(harness: RouterTestingHarness, title = pending.title) {
    click(harness, 'Review completion for ' + title);
    return harness.routeDebugElement!.query(By.directive(TaskCompletion)).injector.get(TaskCompletion);
  }

  function completionRequest() {
    return http.expectOne({ method: 'PUT', url: completion });
  }


  it('sends all verified list filters and reads the bare progress and page DTO', () => {
    const api = TestBed.inject(OnboardingApiService);
    let response: OnboardingPage | undefined;
    const query = { employeeId: id, departmentId, status: 'Pending', ownerRole: 'Employee',
      page: 2, pageSize: 10 } as const;
    api.list(query).subscribe((value) => response = value);
    const request = listRequest();
    for (const [key, value] of Object.entries(query)) expect(request.request.params.get(key)).toBe(String(value));
    expect(request.request.headers.has('Authorization')).toBe(true);
    request.flush(page);
    expect(response).toEqual(page);
  });

  it('loads the exact employee route without fabricated pagination or envelopes', () => {
    const api = TestBed.inject(OnboardingApiService);
    api.getEmployee(id).subscribe((response) => expect(response).toEqual(checklist));
    const request = http.expectOne({ method: 'GET', url: apiChecklist });
    expect(request.request.params.keys()).toEqual([]);
    request.flush(checklist);
  });

  it('sends task version, row version and confirmation exactly, preserves bare success and never retries conflicts', () => {
    const api = TestBed.inject(OnboardingApiService);
    const request = { taskVersion: 1, rowVersion: task.rowVersion, completed: true, completionNote: 'Delivered' } as const;
    const response = { task, progress, isReplay: false };
    api.complete(taskId, request).subscribe((actual) => expect(actual).toEqual(response));
    let write = http.expectOne({ method: 'PUT', url: completion });
    expect(write.request.body).toEqual(request);
    expect(write.request.headers.has('Authorization')).toBe(true);
    write.flush(response);
    api.complete(taskId, request).subscribe({ error: (failure) => {
      expect(failure.status).toBe(409);
      expect(failure.error.code).toBe('Conflict');
    } });
    write = http.expectOne({ method: 'PUT', url: completion });
    write.flush({ success: false, code: 'Conflict', message: 'Refresh' }, { status: 409, statusText: 'Conflict' });
    http.expectNone(completion);
  });

  it('renders HR names and scoped progress, applies filters, cancels stale pagination and clears filters', async () => {
    const harness = await RouterTestingHarness.create();
    const component = await harness.navigateByUrl(root, OnboardingList);
    expect(harness.routeNativeElement?.textContent).toContain('Loading onboarding');
    employeeLookup();
    http.expectOne((request) => request.url === '/api/v1/departments').flush({
      items: [{ departmentId, name: 'Engineering', isArchived: false }], page: 1, pageSize: 100, totalCount: 1,
    });
    const initial = listRequest();
    expect(initial.request.params.keys().sort()).toEqual(['page', 'pageSize']);
    initial.flush(page);
    harness.detectChanges();
    await harness.fixture.whenStable();
    http.expectOne({ method: 'GET', url: apiEmployee }).flush(envelope(employee));
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('a[href="' + individual + '"]')?.textContent).toContain('Test Employee');
    expect(harness.routeNativeElement?.textContent).toContain('3 of 8 tasks completed');
    expect(harness.routeNativeElement?.textContent).toContain('21 matching tasks · 1 on this page');
    expect(harness.routeNativeElement?.textContent).toContain('Unassigned');
    click(harness, 'Next');
    const old = listRequest();
    expect(old.request.params.get('page')).toBe('2');
    component.filters.patchValue({ employeeId: id, departmentId, ownerRole: 'HRManager', status: 'Completed', pageSize: 10 });
    click(harness, 'Apply filters');
    expect(old.cancelled).toBe(true);
    const filtered = listRequest();
    for (const [key, value] of Object.entries({ employeeId: id, departmentId, ownerRole: 'HRManager',
      status: 'Completed', page: 1, pageSize: 10 })) expect(filtered.request.params.get(key)).toBe(String(value));
    filtered.flush({ ...page, items: [], totalCount: 0 });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No onboarding tasks to show');
    click(harness, 'Clear filters');
    employeeLookup();
    const cleared = listRequest();
    expect(cleared.request.params.keys().sort()).toEqual(['page', 'pageSize']);
    cleared.flush({ ...page, items: [], totalCount: 0 });
  });

  it('uses the Employee directory ID for self-navigation and never requests HR lookups or exposes HR notes', async () => {
    signIn('Employee');
    const harness = await RouterTestingHarness.create(root);
    employeeLookup(true);
    listRequest().flush(page);
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('a[href="' + individual + '"]')?.textContent).toContain('My onboarding checklist');
    expect(harness.routeNativeElement?.textContent).not.toContain(userId);
    expect(harness.routeNativeElement?.textContent).not.toContain(task.completionNote);
    expect(harness.routeNativeElement?.textContent).not.toContain('Find an employee');
    http.expectNone((request) => request.url === '/api/v1/departments' || request.url === apiEmployee);
    await harness.navigateByUrl(individual);
    employeeLookup(true);
    http.expectOne(apiChecklist).flush(checklist);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Test Employee');
    expect(harness.routeNativeElement?.textContent).toContain('4 Jan 2030');
    expect(harness.routeNativeElement?.textContent).not.toContain(task.completionNote);
    await harness.navigateByUrl(individual.replace(id, userId));
    employeeLookup(true);
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Employee onboarding was not found');
    http.expectNone((request) => request.url.endsWith('/onboarding') && request.url.startsWith('/api/v1/employees/'));
  });

  it('reports safe errors, retries reads and renders prerequisites without navigating to backend action URLs', async () => {
    const harness = await RouterTestingHarness.create(individual);
    http.expectOne(apiChecklist).flush({ message: 'Private backend exception' }, { status: 403, statusText: 'Forbidden' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('You do not have access');
    expect(harness.routeNativeElement?.textContent).not.toContain('Private backend exception');
    click(harness, 'Try again');
    const policy = { ...task, taskId: activationId, status: 'Pending', ownerRole: 'Employee',
      title: 'Acknowledge policy', taskType: 'PolicyAcknowledgement', policyVersion: 2,
      policyVersionUrl: 'https://example.test/untrusted', policyAcknowledgementUrl: '/api/v1/policies/2/acknowledgements',
      completedAtUtc: null, completionNote: null, canAcknowledgePolicy: true } as const;
    http.expectOne(apiChecklist).flush({ ...checklist, tasks: [task, policy] });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('exact published policy version');
    expect(harness.routeNativeElement?.textContent).toContain('Completed');
    expect(harness.routeNativeElement?.textContent).toContain('Pending');
    expect(harness.routeNativeElement?.querySelectorAll('a').length).toBe(1);
    http.expectNone((request) => request.method === 'PUT' || request.url.includes('acknowledgements'));
  });

  it.each(['CEO', 'Candidate'] as const)('denies both onboarding routes to %s', async (role) => {
    signIn(role);
    const harness = await RouterTestingHarness.create();
    for (const route of [root, individual]) {
      await harness.navigateByUrl(route);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
    }
    http.expectNone((request) => request.url.includes('onboarding'));
  });

  it('links the employee detail record to its checklist by employee ID', async () => {
    const harness = await RouterTestingHarness.create('/workspace/people/employees/' + id);
    http.expectOne(apiEmployee).flush(envelope(employee));
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('a[href="' + individual + '"]')?.textContent).toContain('View onboarding checklist');
  });

  it('requires review, a valid HR note and confirmation, sends exact versions once and refreshes progress', async () => {
    const harness = await openChecklist();
    const review = openReview(harness);
    expect(document.activeElement?.textContent).toContain('Review completion for');
    review.form.setValue({ note: '   ', confirmed: true });
    review.submit();
    expect(review.error()).toContain('Enter a completion note');
    review.form.setValue({ note: 'Received\nby employee', confirmed: true });
    review.submit();
    expect(review.error()).toContain('control characters');
    review.form.setValue({ note: 'A'.repeat(2001), confirmed: true });
    review.submit();
    review.form.setValue({ note: ' Delivered to employee ', confirmed: false });
    review.submit();
    http.expectNone(completion);
    review.form.controls.confirmed.setValue(true);
    click(harness, 'Confirm completion');
    review.submit();
    const write = completionRequest();
    expect(write.request.body).toEqual({
      taskVersion: 3, rowVersion: pending.rowVersion, completed: true, completionNote: 'Delivered to employee',
    });
    const completedTask = { ...pending, status: 'Completed', canComplete: false };
    write.flush({ task: completedTask, progress, isReplay: false });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Loading employee onboarding');
    const updatedProgress = { ...progress, completedTasks: 4, pendingTasks: 4, completionPercentage: 50 };
    http.expectOne(apiChecklist).flush({ ...checklist, tasks: [completedTask], progress: updatedProgress });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('4 of 8 tasks completed');
    expect(harness.routeNativeElement?.textContent).not.toContain('Review completion for');
    expect(document.activeElement?.textContent).toContain('Task completion recorded');
  });

  it('offers HR review for tasks assigned to this actor or unassigned and restores focus on cancel', async () => {
    const assigned = { ...pending, title: 'Assigned to me', assignedUserId: userId };
    const other = { ...pending, taskId: activationId, title: 'Assigned elsewhere', assignedUserId: activationId };
    const historical = { ...pending, taskId: departmentId, title: 'Completed version', status: 'Completed' } as const;
    const harness = await openChecklist([assigned, other, historical]);
    expect(harness.routeNativeElement?.textContent).not.toContain('Review completion for Assigned elsewhere');
    expect(harness.routeNativeElement?.textContent).not.toContain('Review completion for Completed version');
    openReview(harness, assigned.title);
    click(harness, 'Cancel review');
    expect(document.activeElement?.textContent).toContain('Review completion for Assigned to me');
    http.expectNone(completion);
  });

  it('enforces assignment, actual employee profile prerequisites and the policy completion boundary', async () => {
    signIn('Employee');
    const profileTask = { ...pending, taskType: 'ProfileCompletion', ownerRole: 'Employee', assignedUserId: userId } as const;
    const policy = { ...profileTask, taskId: activationId, taskType: 'PolicyAcknowledgement',
      title: 'Policy', policyVersion: 2, canAcknowledgePolicy: true, policyVersionUrl: 'https://example.test/' } as const;
    const other = { ...profileTask, taskId: departmentId, title: 'Someone else', assignedUserId: activationId };
    const harness = await openChecklist([profileTask, policy, other]);
    expect(harness.routeNativeElement?.textContent).toContain('name and phone number');
    expect(harness.routeNativeElement?.textContent).not.toContain('Review completion for');
    profile.update((user) => user && ({ ...user, phoneNumber: '0123456789' }));
    harness.detectChanges();
    await harness.fixture.whenStable();
    employeeLookup(true);
    http.expectOne(apiChecklist).flush({ ...checklist, tasks: [profileTask, policy, other] });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Review completion for Policy');
    expect(harness.routeNativeElement?.textContent).not.toContain('Review completion for Someone else');
    const review = openReview(harness);
    review.form.controls.confirmed.setValue(true);
    review.submit();
    const write = completionRequest();
    expect(write.request.body).toEqual({ taskVersion: 3, rowVersion: pending.rowVersion, completed: true });
    write.flush({}, { status: 403, statusText: 'Forbidden' });
    expect(review.recovery()).toBe('reload');
  });

  it('blocks stale versions until an explicit reload and a new review', async () => {
    const harness = await openChecklist();
    const review = openReview(harness);
    review.form.setValue({ note: 'Verified', confirmed: true });
    review.submit();
    completionRequest().flush({ code: 'Conflict' }, { status: 409, statusText: 'Conflict' });
    review.submit();
    review.retry();
    http.expectNone(completion);
    expect(review.form.controls.note.value).toBe('Verified');
    harness.detectChanges();
    click(harness, 'Reload checklist');
    http.expectOne(apiChecklist).flush({ ...checklist, tasks: [{ ...pending, taskVersion: 4, rowVersion: 'AAAAAAAAAAM=' }] });
    harness.detectChanges();
    const current = openReview(harness);
    current.form.setValue({ note: 'Verified again', confirmed: true });
    current.submit();
    const next = completionRequest();
    expect(next.request.body).toEqual({ taskVersion: 4, rowVersion: 'AAAAAAAAAAM=', completed: true, completionNote: 'Verified again' });
    next.flush({}, { status: 400, statusText: 'Bad request' });
    expect(current.form.controls.note.value).toBe('Verified again');
  });

  it('retries only the original request after an ambiguous failure and refreshes the list on replay', async () => {
    const harness = await RouterTestingHarness.create(root);
    employeeLookup();
    http.expectOne((req) => req.url === '/api/v1/departments').flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    listRequest().flush({ ...page, items: [pending] });
    harness.detectChanges();
    await harness.fixture.whenStable();
    http.expectOne(apiEmployee).flush(envelope(employee));
    const review = openReview(harness);
    review.form.setValue({ note: 'Equipment delivered', confirmed: true });
    review.submit();
    const first = completionRequest();
    const original = first.request.body;
    first.error(new ProgressEvent('network'));
    http.expectNone(completion);
    review.form.controls.note.setValue('Changed draft');
    harness.detectChanges();
    click(harness, 'Check original submission');
    review.retry();
    const repeated = completionRequest();
    expect(repeated.request.body).toEqual(original);
    repeated.flush({ task: { ...task, taskVersion: 3 }, progress, isReplay: true });
    listRequest().flush({ ...page, items: [], totalCount: 0 });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('The original completion was already recorded.');
    http.expectNone(completion);
  });

  it('isolates pending mutations when the employee route changes', async () => {
    const harness = await openChecklist();
    const review = openReview(harness);
    review.form.setValue({ note: 'Delivered', confirmed: true });
    review.submit();
    const write = completionRequest();
    await harness.navigateByUrl(individual.replace(id, departmentId));
    http.expectOne(apiChecklist.replace(id, departmentId)).flush({ ...checklist, employeeId: departmentId, tasks: [] });
    harness.detectChanges();
    expect(write.cancelled).toBe(true);
    expect(harness.routeNativeElement?.textContent).not.toContain('Task completion recorded');
    http.expectNone(completion);
  });


  it('ignores a completion that arrives after pagination starts and before the old view is destroyed', async () => {
    const harness = await RouterTestingHarness.create();
    const list = await harness.navigateByUrl(root, OnboardingList);
    employeeLookup();
    http.expectOne((req) => req.url === '/api/v1/departments').flush({ items: [], page: 1, pageSize: 100, totalCount: 0 });
    listRequest().flush({ ...page, items: [pending] });
    harness.detectChanges();
    await harness.fixture.whenStable();
    http.expectOne(apiEmployee).flush(envelope(employee));
    const review = openReview(harness);
    review.form.setValue({ note: 'Delivered', confirmed: true });
    review.submit();
    const pendingWrite = completionRequest();
    list.goToPage(2);
    const nextPage = listRequest();
    pendingWrite.flush({ task: { ...task, taskVersion: 3 }, progress, isReplay: false });
    expect(nextPage.cancelled).toBe(false);
    expect(list.completionMessage()).toBe('');
    http.expectNone((req) => req.url === apiList);
    nextPage.flush({ ...page, items: [], page: 2 });
    harness.detectChanges();
  });

  it('preserves the exact original payload when an HTTP success has an unreadable response body', async () => {
    const harness = await openChecklist();
    const first = new Subject<OnboardingCompletionResponse>();
    const api = TestBed.inject(OnboardingApiService);
    const complete = vi.spyOn(api, 'complete').mockReturnValueOnce(first);
    const review = openReview(harness);
    review.form.setValue({ note: 'Delivered', confirmed: true });
    review.submit();
    first.error(new HttpErrorResponse({ status: 200, error: new SyntaxError('Unreadable reply') }));
    expect(review.recovery()).toBe('retry');
    review.form.controls.note.setValue('Changed draft');
    review.submit();
    expect(complete).toHaveBeenCalledTimes(1);
    review.retry();
    const retry = completionRequest();
    expect(retry.request.body).toEqual({ taskVersion: 3, rowVersion: pending.rowVersion, completed: true, completionNote: 'Delivered' });
    retry.flush({ task: { ...task, taskVersion: 3 }, progress, isReplay: true });
    http.expectOne(apiChecklist).flush(checklist);
  });

});
