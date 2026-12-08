import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { authInterceptor } from '../../../core/auth/auth.interceptor';
import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeApiService } from './employee-api.service';
import { EmployeeDetailsResponse, EmployeeOperationResult } from './employee.models';

describe('EmployeeApiService', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const departmentId = '22222222-2222-4222-8222-222222222222';
  const root = '/api/v1/employees';
  const detail = `${root}/${id}`;
  const rowVersion = 'opaque+/row=';
  const employee: EmployeeDetailsResponse = {
    id, departmentId, rowVersion, userId: '33333333-3333-4333-8333-333333333333',
    employeeNumber: 'TEST-1', fullName: 'Test Employee', department: 'Engineering', designation: 'Engineer',
    employmentType: 'FullTime', joiningDate: '2030-02-02', workEmail: null, workEmailVerifiedAtUtc: null, isActive: true,
  };
  const update = { departmentId, designation: 'Lead', employmentType: 'FullTime', rowVersion, reason: 'Test update' };
  const token = 'ab12'.repeat(16);
  let api: EmployeeApiService;
  let http: HttpTestingController;

  function envelope<T>(data: T): EmployeeOperationResult<T> {
    return { success: true, code: 'Success', message: 'Success.', data };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
      { provide: AuthService, useValue: {
        accessToken: () => of('test-bearer'),
        clear: () => undefined,
        getSessionGeneration: () => 0,
        isAuthenticated: () => true,
      } },
      { provide: Router, useValue: { navigateByUrl: () => Promise.resolve(true) } },
    ] });
    api = TestBed.inject(EmployeeApiService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('lists API-051 using exact filters, including false, and preserves the response envelope', async () => {
    const result = firstValueFrom(api.list({ search: '  Taylor  ', departmentId, isActive: false, page: 2, pageSize: 10 }));
    const request = http.expectOne({ method: 'GET', url: root + `?page=2&pageSize=10&search=Taylor&departmentId=${departmentId}&isActive=false` });
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-bearer');
    const response = envelope({ items: [employee], page: 2, pageSize: 10, totalCount: 11 });
    request.flush(response);
    expect(await result).toEqual(response);
  });

  it('omits absent list filters', async () => {
    const result = firstValueFrom(api.list());
    http.expectOne({ method: 'GET', url: root + '?page=1&pageSize=20' })
      .flush(envelope({ items: [], page: 1, pageSize: 20, totalCount: 0 }));
    expect((await result).data?.items).toEqual([]);
  });

  it('reads both API-052 projections without reshaping nullable properties', async () => {
    const limited = { id, role: 'Employee', fullName: 'Test Employee', department: 'Engineering', designation: 'Engineer', isActive: true };
    for (const projection of [employee, limited]) {
      const result = firstValueFrom(api.getDetails(id));
      http.expectOne({ method: 'GET', url: detail }).flush(envelope(projection));
      expect(await result).toEqual(envelope(projection));
    }
  });

  it('patches API-053 with the exact optimistic concurrency token', async () => {
    const result = firstValueFrom(api.update(id, update));
    const request = http.expectOne({ method: 'PATCH', url: detail });
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-bearer');
    expect(request.request.body).toEqual(update);
    request.flush(envelope(employee));
    expect(await result).toEqual(envelope(employee));
  });

  it('requests API-054 through authenticated HTTP and returns verification metadata', async () => {
    const body = { workEmail: 'test@example.test' };
    const result = firstValueFrom(api.requestWorkEmailVerification(id, body));
    const request = http.expectOne({ method: 'POST', url: detail + '/work-email-verifications' });
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-bearer');
    expect(request.request.body).toEqual(body);
    const response = envelope({ verificationId: id, expiresAtUtc: '2030-03-01T10:00:00Z' });
    request.flush(response);
    expect(await result).toEqual(response);
  });

  it('confirms API-055 anonymously with only the token and preserves the Boolean envelope', async () => {
    const result = firstValueFrom(api.confirmWorkEmailVerification({ token }));
    const request = http.expectOne({ method: 'POST', url: root + '/work-email-verifications/confirm' });
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.body).toEqual({ token });
    request.flush(envelope(true));
    expect(await result).toEqual(envelope(true));
  });

  it('reads paged API-056 with nullable history snapshots', async () => {
    const result = firstValueFrom(api.getEmploymentHistory(id, { page: 2, pageSize: 10 }));
    const response = envelope({
      items: [{ id, changeType: 'EmployeeUpdated', previousValuesJson: null, newValuesJson: null,
        reason: 'Test change', changedAtUtc: '2030-01-01T19:30:00Z' }], page: 2, pageSize: 10, totalCount: 11,
    });
    http.expectOne({ method: 'GET', url: detail + '/employment-history?page=2&pageSize=10' }).flush(response);
    expect(await result).toEqual(response);
  });

  for (const [status, statusText, code] of [
    [400, 'Bad Request', 'ValidationError'], [403, 'Forbidden', 'Forbidden'],
    [404, 'Not Found', 'NotFound'], [409, 'Conflict', 'Conflict'],
  ] as const) {
    it(`preserves HTTP ${status} and the error envelope without retrying PATCH`, async () => {
      const result = firstValueFrom(api.update(id, update));
      const body = { success: false, code, message: 'Test failure', data: null };
      const rejected = expect(result).rejects.toMatchObject({ status, error: body });
      http.expectOne({ method: 'PATCH', url: detail }).flush(body, { status, statusText });
      await rejected;
      http.expectNone(detail);
    });
  }

  it('propagates verification throttling and network failures without retrying', async () => {
    const url = detail + '/work-email-verifications';
    for (const status of [429, 0]) {
      const result = firstValueFrom(api.requestWorkEmailVerification(id, { workEmail: 'test@example.test' }));
      const rejected = expect(result).rejects.toMatchObject({ status });
      const request = http.expectOne({ method: 'POST', url });
      if (status) request.flush(null, { status, statusText: 'Too Many Requests' });
      else request.error(new ProgressEvent('error'));
      await rejected;
      http.expectNone(url);
    }
  });
});
