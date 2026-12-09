import { HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { vi } from 'vitest';

import { authInterceptor } from '../../../core/auth/auth.interceptor';
import { AuthService } from '../../../core/auth/auth.service';
import { ActivationApiService } from './activation-api.service';
import {
  ActivateEmployeeRequest,
  ActivationErrorResponse,
  ActivationValidationProblem,
  ApplicationWorkEmailVerificationResponse,
  EmployeeActivationResponse,
} from './activation.models';

describe('ActivationApiService', () => {
  const applicationId = '11111111-1111-4111-8111-111111111111';
  const offerVersionId = '22222222-2222-4222-8222-222222222222';
  const verificationId = '33333333-3333-4333-8333-333333333333';
  const departmentId = '44444444-4444-4444-8444-444444444444';
  const root = `/api/v1/applications/${applicationId}`;
  const verificationUrl = root + '/work-email-verifications';
  const confirmationUrl = verificationUrl + '/confirm';
  const activationUrl = root + '/activation';
  const idempotencyKey = 'Activation.Test-v1_ABC';
  const verify = { workEmail: 'Test.Employee@example.test', offerVersionId, applicationRowVersion: 'app+/version=' };
  const confirm = { token: 'Ab01'.repeat(16) };
  const activate: ActivateEmployeeRequest = {
    offerVersionId, workEmailVerificationId: verificationId, employeeNumber: 'EMP-0008',
    departmentId, designation: 'Test engineer', joiningDate: '2030-03-15',
    applicationRowVersion: verify.applicationRowVersion, offerVersionRowVersion: 'accepted+/version=',
  };
  const pending: ApplicationWorkEmailVerificationResponse = {
    verificationId, applicationId, offerVersionId, status: 'Pending',
    createdAtUtc: '2030-03-01T10:00:00Z', expiresAtUtc: '2030-03-01T11:00:00Z', confirmedAtUtc: null,
  };
  const activated: EmployeeActivationResponse = {
    activationId: '55555555-5555-4555-8555-555555555555', applicationId, offerVersionId,
    employeeId: '66666666-6666-4666-8666-666666666666', userId: '77777777-7777-4777-8777-777777777777',
    employeeNumber: activate.employeeNumber, applicationStage: 'Hired', role: 'Employee',
    joiningDate: activate.joiningDate, activatedAtUtc: '2030-03-01T10:30:00Z',
    allocatedOpeningNumber: 1, onboardingTaskCount: 4, isReplay: false,
  };

  let api: ActivationApiService;
  let http: HttpTestingController;
  const accessToken = vi.fn(() => of('test-session'));
  const clear = vi.fn();
  const navigate = vi.fn(async () => true);

  beforeEach(() => {
    accessToken.mockClear();
    clear.mockClear();
    navigate.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(),
        { provide: AuthService, useValue: {
          accessToken,
          clear,
          getSessionGeneration: () => 0,
          isAuthenticated: () => true,
        } },
        { provide: Router, useValue: { navigateByUrl: navigate } },
      ],
    });
    api = TestBed.inject(ActivationApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests verification through authenticated HttpClient and preserves the bare pending response', async () => {
    const result = firstValueFrom(api.requestWorkEmailVerification(applicationId, verify));
    const request = http.expectOne({ method: 'POST', url: verificationUrl });
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-session');
    expect(request.request.body).toEqual(verify);
    request.flush(pending);
    expect(await result).toEqual(pending);
  });

  it('returns the existing confirmed ID using the same request contract', async () => {
    const result = firstValueFrom(api.requestWorkEmailVerification(applicationId, verify));
    const confirmed: ApplicationWorkEmailVerificationResponse = {
      ...pending, status: 'Confirmed', confirmedAtUtc: '2030-03-01T10:15:00Z',
    };
    const request = http.expectOne({ method: 'POST', url: verificationUrl });
    expect(request.request.body).toEqual(verify);
    request.flush(confirmed);
    expect(await result).toEqual(confirmed);
  });

  it('confirms anonymously with the exact token in the body and the bare response', async () => {
    const result = firstValueFrom(api.confirmWorkEmailVerification(applicationId, confirm));
    const request = http.expectOne({ method: 'POST', url: confirmationUrl });
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(accessToken).not.toHaveBeenCalled();
    expect(request.request.body).toEqual(confirm);
    const response = { applicationId, verified: true };
    request.flush(response);
    expect(await result).toEqual(response);
  });

  it('activates with the exact body and header and preserves replay and identity fields', async () => {
    for (const isReplay of [false, true]) {
      const result = firstValueFrom(api.activate(applicationId, activate, idempotencyKey));
      const request = http.expectOne({ method: 'POST', url: activationUrl });
      expect(request.request.headers.get('Authorization')).toBe('Bearer test-session');
      expect(request.request.headers.getAll('Idempotency-Key')).toEqual([idempotencyKey]);
      expect(request.request.body).toEqual(activate);
      const response = { ...activated, isReplay };
      request.flush(response);
      expect(await result).toEqual(response);
    }
    http.expectNone(activationUrl);
  });

  it('rejects invalid keys before HTTP and accepts both length boundaries unchanged', async () => {
    for (const key of ['', 'A'.repeat(15), 'A'.repeat(129), 'A'.repeat(16) + '\n', 'Not a valid activation key', 'A'.repeat(15) + 'é']) {
      await expect(firstValueFrom(api.activate(applicationId, activate, key))).rejects.toBeInstanceOf(TypeError);
    }
    http.expectNone(activationUrl);
    for (const key of ['A'.repeat(16), 'z'.repeat(127) + '.']) {
      const result = firstValueFrom(api.activate(applicationId, activate, key));
      const request = http.expectOne({ method: 'POST', url: activationUrl });
      expect(request.request.headers.getAll('Idempotency-Key')).toEqual([key]);
      request.flush(activated);
      expect(await result).toEqual(activated);
    }
  });

  for (const [status, statusText, errorCode] of [
    [400, 'Bad Request', 'InvalidActivationRequest'],
    [403, 'Forbidden', 'ActivationForbidden'],
    [404, 'Not Found', 'ApplicationNotFound'],
    [409, 'Conflict', 'IdempotencyKeyConflict'],
    [500, 'Internal Server Error', 'ActivationInternalError'],
    [503, 'Service Unavailable', 'ServiceUnavailable'],
  ] as const) {
    it(`propagates HTTP ${status} and the controller error without retrying activation`, async () => {
      const body: ActivationErrorResponse = { errorCode, message: 'Synthetic failure' };
      const result = firstValueFrom(api.activate(applicationId, activate, idempotencyKey));
      const rejected = expect(result).rejects.toMatchObject({ status, error: body });
      http.expectOne(activationUrl).flush(body, { status, statusText });
      await rejected;
      http.expectNone(activationUrl);
    });
  }

  it('preserves model-binding validation details and invalid-token failures', async () => {
    const binding: ActivationValidationProblem = { status: 400, errors: { Token: ['Synthetic validation error'] } };
    const invalid: ActivationErrorResponse = {
      errorCode: 'InvalidApplicationWorkEmailVerification', message: 'Synthetic invalid token',
    };
    for (const body of [binding, invalid]) {
      const result = firstValueFrom(api.confirmWorkEmailVerification(applicationId, confirm));
      const rejected = expect(result).rejects.toMatchObject({ status: 400, error: body });
      http.expectOne(confirmationUrl).flush(body, { status: 400, statusText: 'Bad Request' });
      await rejected;
      http.expectNone(confirmationUrl);
    }
  });

  it('propagates rate limiting for verification and confirmation without retries', async () => {
    const requests = [
      { url: verificationUrl, request: api.requestWorkEmailVerification(applicationId, verify) },
      { url: confirmationUrl, request: api.confirmWorkEmailVerification(applicationId, confirm) },
    ];
    for (const { url, request } of requests) {
      const result = firstValueFrom<unknown>(request);
      const rejected = expect(result).rejects.toMatchObject({ status: 429, error: null });
      http.expectOne(url).flush(null, { status: 429, statusText: 'Too Many Requests' });
      await rejected;
      http.expectNone(url);
    }
  });

  it('delegates authenticated 401 to the shared interceptor while anonymous confirmation bypasses it', async () => {
    const confirmation = firstValueFrom(api.confirmWorkEmailVerification(applicationId, confirm));
    const publicError = expect(confirmation).rejects.toMatchObject({ status: 401 });
    http.expectOne(confirmationUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
    await publicError;
    expect(clear).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();

    const verification = firstValueFrom(api.requestWorkEmailVerification(applicationId, verify));
    const authError = expect(verification).rejects.toMatchObject({ status: 401 });
    http.expectOne(verificationUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
    await authError;
    expect(clear).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('propagates network failure without retrying or changing the activation key', async () => {
    const result = firstValueFrom(api.activate(applicationId, activate, idempotencyKey));
    const rejected = expect(result).rejects.toBeInstanceOf(HttpErrorResponse);
    const request = http.expectOne(activationUrl);
    expect(request.request.headers.get('Idempotency-Key')).toBe(idempotencyKey);
    request.error(new ProgressEvent('error'));
    await rejected;
    await expect(result).rejects.toMatchObject({ status: 0 });
    http.expectNone(activationUrl);
  });
});
