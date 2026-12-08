import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { AccessApiService } from './access-api.service';

describe('AccessApiService', () => {
  let service: AccessApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(AccessApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('registers using the exact candidate DTO', () => {
    const payload = {
      fullName: 'Example Candidate',
      email: 'candidate@example.test',
      password: 'Example!123',
      confirmPassword: 'Example!123',
    };

    service.register(payload).subscribe((response) => {
      expect(response.success).toBe(true);
    });

    const request = http.expectOne('/api/v1/auth/register');

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);
    expect(request.request.body.role).toBeUndefined();

    request.flush(
      { success: true, message: 'Account created.' },
      { status: 201, statusText: 'Created' },
    );
  });

  it('uses the exact email verification contract', () => {
    const payload = {
      email: 'candidate@example.test',
      token: 'unit-test-token',
    };

    service.verifyEmail(payload).subscribe();

    const request = http.expectOne('/api/v1/auth/verify-email');

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);

    request.flush({ success: true, message: 'Verified.' });
  });

  it('uses the resend verification endpoint', () => {
    const payload = { email: 'candidate@example.test' };

    service.resendVerification(payload).subscribe();

    const request = http.expectOne(
      '/api/v1/auth/resend-verification',
    );

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);

    request.flush(
      { success: true, message: 'If eligible, email will be sent.' },
      { status: 202, statusText: 'Accepted' },
    );
  });

  it('uses the forgot password endpoint', () => {
    const payload = { email: 'candidate@example.test' };

    service.forgotPassword(payload).subscribe();

    const request = http.expectOne(
      '/api/v1/auth/forgot-password',
    );

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);

    request.flush(
      { success: true, message: 'If eligible, email will be sent.' },
      { status: 202, statusText: 'Accepted' },
    );
  });

  it('uses the exact reset password DTO', () => {
    const payload = {
      email: 'candidate@example.test',
      token: 'unit-test-token',
      newPassword: 'Example!456',
      confirmPassword: 'Example!456',
    };

    service.resetPassword(payload).subscribe();

    const request = http.expectOne('/api/v1/auth/reset-password');

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(payload);

    request.flush({ success: true, message: 'Password reset.' });
  });
});
