import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { PEOPLE_ROUTES } from '../people.routes';
import { EmployeeDetails } from './employee-details';
import { EmployeeDirectory } from './employee-directory';
import { EmployeeDetailsResponse, EmployeeProjection } from './employee.models';

@Component({ template: 'Denied' })
class Denied {}

describe('Employee read screens', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const userId = '22222222-2222-4222-8222-222222222222';
  const departmentId = '33333333-3333-4333-8333-333333333333';
  const formerDepartment = '44444444-4444-4444-8444-444444444444';
  const root = '/api/v1/employees';
  const detail = `${root}/${id}`;
  const path = '/workspace/people/employees';
  const profile = signal<UserProfile | null>(null);
  const employee: EmployeeDetailsResponse = {
    id, userId, departmentId, employeeNumber: 'PRIVATE-EMP-1', fullName: 'Test Employee', department: 'Engineering',
    designation: 'Lead Engineer', employmentType: 'FullTime', joiningDate: '2030-01-03',
    workEmail: 'private@example.test', workEmailVerifiedAtUtc: '2030-01-03T19:30:00Z',
    isActive: true, rowVersion: 'private-row-version',
  };
  let http: HttpTestingController;

  function signIn(role: AppRole): void {
    profile.set({ role, userId, fullName: 'Test User', email: 'user@example.test',
      phoneNumber: null, emailConfirmed: true, isActive: true });
  }

  function result<T>(data: T) {
    return { success: true, code: 'Success', message: '', data };
  }

  function list(items: EmployeeProjection[] = [employee], page = 1, pageSize = 20, totalCount = items.length) {
    return result({ items, page, pageSize, totalCount });
  }

  function expectList() {
    return http.expectOne((request) => request.method === 'GET' && request.url === root);
  }

  function departments(): void {
    const request = http.expectOne((req) => req.url === '/api/v1/departments');
    expect(request.request.params.get('includeArchived')).toBe('true');
    request.flush({ items: [
      { departmentId, name: 'Engineering', isArchived: false },
      { departmentId: formerDepartment, name: 'Operations', isArchived: true },
    ], page: 1, pageSize: 100, totalCount: 2 });
  }

  function click(harness: RouterTestingHarness, label: string): void {
    const control = Array.from(harness.routeNativeElement!.querySelectorAll<HTMLElement>('button, a'))
      .find((element) => element.textContent?.trim() === label);
    if (!control) throw Error(`Missing ${label}`);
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
      { provide: AuthService, useValue: { profile, isAuthenticated: () => !!profile() } },
    ] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('shows HR department options, applies filters, paginates and clears filters', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl(path + '?page=2', EmployeeDirectory);
    expect(harness.routeNativeElement?.textContent).toContain('Loading employees');
    departments();
    expectList().flush(list([employee], 2, 20, 21));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Operations (archived)');
    expect(harness.routeNativeElement?.textContent).toContain(employee.fullName);
    expect(harness.routeNativeElement?.textContent).not.toContain(employee.workEmail);
    page.form.setValue({ search: ' Lead ', departmentId, active: 'false', pageSize: 10 });
    click(harness, 'Apply filters');
    await harness.fixture.whenStable();
    const filtered = expectList();
    for (const [key, value] of Object.entries({ search: 'Lead', departmentId, isActive: 'false', page: '1', pageSize: '10' })) {
      expect(filtered.request.params.get(key)).toBe(value);
    }
    filtered.flush(list([{ ...employee, isActive: false }], 1, 10, 11));
    harness.detectChanges();
    click(harness, 'Next');
    await harness.fixture.whenStable();
    const next = expectList();
    expect(next.request.params.get('page')).toBe('2');
    next.flush(list([employee], 2, 10, 11));
    harness.detectChanges();
    click(harness, 'Clear filters');
    await harness.fixture.whenStable();
    const cleared = expectList();
    expect(cleared.request.params.keys()).toEqual(['page', 'pageSize']);
    cleared.flush(list([]));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No employees');
  });

  it('cancels a superseded list and safely retries network or operation errors', async () => {
    signIn('CEO');
    const harness = await RouterTestingHarness.create(path);
    const stale = expectList();
    await harness.navigateByUrl(path + '?search=Lead', EmployeeDirectory);
    expect(stale.cancelled).toBe(true);
    expectList().error(new ProgressEvent('error'));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Unable to connect');
    click(harness, 'Try again');
    expectList().flush({ success: false, code: 'Forbidden', message: 'Sensitive fixture' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('do not have access');
    expect(harness.routeNativeElement?.textContent).not.toContain('Sensitive fixture');
    click(harness, 'Try again');
    expectList().flush(list());
    http.expectNone((req) => req.url === '/api/v1/departments');
  });

  it('gives employees a self-navigation path using the employee ID and preserves directory filters when returning', async () => {
    signIn('Employee');
    const harness = await RouterTestingHarness.create(path + '?search=Test&isActive=true');
    expectList().flush(list([employee, { ...employee, userId: 'unexpected', fullName: 'Private other employee' }]));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).not.toContain('Private other employee');
    click(harness, 'View details');
    await harness.fixture.whenStable();
    http.expectOne({ method: 'GET', url: detail }).flush(result(employee));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(employee.employeeNumber);
    expect(harness.routeNativeElement?.textContent).toContain('3 Jan 2030');
    expect(harness.routeNativeElement?.textContent).toContain('01:00');
    click(harness, 'Back to employees');
    await harness.fixture.whenStable();
    const back = expectList();
    expect(back.request.params.get('search')).toBe('Test');
    expect(back.request.params.get('isActive')).toBe('true');
    back.flush(list());
    http.expectNone((req) => req.url === '/api/v1/departments');
  });

  it('suppresses private fields and history for CEO even with a detailed response', async () => {
    signIn('CEO');
    const harness = await RouterTestingHarness.create(`${path}/${id}`);
    http.expectOne(detail).flush(result(employee));
    harness.detectChanges();
    const content = harness.routeNativeElement?.textContent;
    expect(content).toContain(employee.fullName);
    for (const privateField of [employee.employeeNumber, employee.workEmail, 'Employment history', employee.rowVersion]) {
      expect(content).not.toContain(privateField);
    }
    http.expectNone((req) => req.url.includes('employment-history'));
  });

  it('rejects another employee projection for Employee even if accidentally returned', async () => {
    signIn('Employee');
    const harness = await RouterTestingHarness.create(`${path}/${id}`);
    http.expectOne(detail).flush(result({ ...employee, userId: 'different-user' }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('do not have access');
    expect(harness.routeNativeElement?.textContent).not.toContain(employee.fullName);
    http.expectNone((req) => req.url.includes('employment-history'));
  });

  it('shows authorized HR details and parses paginated history with department labels and Colombo time', async () => {
    const harness = await RouterTestingHarness.create(`${path}/${id}`);
    expect(harness.routeNativeElement?.textContent).toContain('Loading employee details');
    http.expectOne(detail).flush(result(employee));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain(employee.workEmail);
    http.expectNone((req) => req.url.includes('employment-history'));
    click(harness, 'Show history');
    await harness.fixture.whenStable();
    departments();
    http.expectOne(detail + '/employment-history?page=1&pageSize=20').flush(result({
      items: [{
        id, changeType: 'EmployeeUpdated', changedAtUtc: '2030-01-03T19:30:00Z', reason: 'Transferred',
        previousValuesJson: JSON.stringify({ DepartmentId: formerDepartment, Designation: 'Assistant', UserId: 'hidden-id' }),
        newValuesJson: JSON.stringify({ DepartmentId: departmentId, Designation: 'Lead Engineer', EmploymentType: 'FullTime' }),
      }], page: 1, pageSize: 20, totalCount: 21,
    }));
    harness.detectChanges();
    const content = harness.routeNativeElement?.querySelector('#employment-history')?.textContent;
    for (const value of ['Operations', 'Assistant', 'Engineering', 'Transferred', '4 Jan 2030', '01:00']) {
      expect(content).toContain(value);
    }
    expect(content).not.toContain('hidden-id');
    expect(content).not.toContain(formerDepartment);
    click(harness, 'Next history page');
    http.expectOne(detail + '/employment-history?page=2&pageSize=20')
      .flush(result({ items: [], page: 2, pageSize: 20, totalCount: 21 }));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('No employment changes');
  });

  it('lets employees read their own history and retry errors without a department request', async () => {
    signIn('Employee');
    const harness = await RouterTestingHarness.create(`${path}/${id}`);
    http.expectOne(detail).flush(result(employee));
    harness.detectChanges();
    click(harness, 'Show history');
    await harness.fixture.whenStable();
    const history = detail + '/employment-history?page=1&pageSize=20';
    http.expectOne(history).flush({ message: 'Private error' }, { status: 500, statusText: 'Server Error' });
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('could not be loaded');
    expect(harness.routeNativeElement?.textContent).not.toContain('Private error');
    click(harness, 'Retry history');
    http.expectOne(history).flush(result({ items: [], page: 1, pageSize: 20, totalCount: 0 }));
    http.expectNone((req) => req.url === '/api/v1/departments');
  });

  for (const [status, statusText, text] of [
    [403, 'Forbidden', 'do not have access'], [404, 'Not Found', 'Employee not found'],
  ] as const) {
    it(`shows safe HTTP ${status} for details and allows retry`, async () => {
      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl(`${path}/${id}`, EmployeeDetails);
      http.expectOne(detail).flush(null, { status, statusText });
      harness.detectChanges();
      expect(harness.routeNativeElement?.textContent).toContain(text);
      click(harness, 'Try again');
      http.expectOne(detail).flush(result(employee));
    });
  }

  for (const url of [path, `${path}/${id}`]) {
    it(`denies Candidate direct access to ${url}`, async () => {
      signIn('Candidate');
      await RouterTestingHarness.create(url);
      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
      http.expectNone((req) => req.url.startsWith(root));
    });
  }
});
