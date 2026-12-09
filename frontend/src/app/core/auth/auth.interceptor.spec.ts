import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import {
  HttpClient,
  provideHttpClient,
  withInterceptors
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting
} from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { TimeoutError } from 'rxjs';
import { AuthService } from './auth.service';
import { authInterceptor } from './auth.interceptor';
import {
  AppRole,
  LoginResponse,
  UserProfile
} from './auth.models';

describe('HR360 authentication interceptor lifecycle', () => {
  let auth: AuthService;
  let client: HttpClient;
  let http: HttpTestingController;

  const storageKey = 'hr360.refresh.v1';

  const navigate = vi.fn(
    (_url: string) => Promise.resolve(true)
  );

  function response(
    role: AppRole,
    expired = false
  ): LoginResponse {
    return {
      success: true,
      message: 'Login successful.',
      userId: `test-${role}`,
      fullName: 'Test User',
      email: 'person@example.test',
      roles: [role],
      accessToken: `access-${role}`,
      refreshToken: `refresh-${role}`,
      expiresAtUtc: new Date(
        Date.now() + (expired ? -1000 : 600000)
      ).toISOString()
    };
  }

  function profile(role: AppRole): UserProfile {
    return {
      userId: `test-${role}`,
      fullName: 'Test User',
      email: 'person@example.test',
      phoneNumber: null,
      role,
      emailConfirmed: true,
      isActive: true
    };
  }

  function loginAs(
    role: AppRole,
    expired = false
  ): void {
    auth.login(
      'person@example.test',
      'Test-password'
    ).subscribe();

    const login = http.expectOne('/api/v1/auth/login');

    expect(login.request.headers.has('Authorization'))
      .toBe(false);

    login.flush(response(role, expired));

    const me = http.expectOne('/api/v1/me');

    expect(me.request.headers.get('Authorization'))
      .toBe(`Bearer access-${role}`);

    me.flush(profile(role));
  }

  beforeEach(() => {
    sessionStorage.clear();
    navigate.mockClear();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([authInterceptor])
        ),
        provideHttpClientTesting(),
        {
          provide: Router,
          useValue: {
            navigateByUrl: navigate,
            url: '/workspace/overview'
          }
        }
      ]
    });

    auth = TestBed.inject(AuthService);
    client = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    http.verify();
    sessionStorage.clear();
  });

  it('refreshes an expired session without interceptor recursion', () => {
    loginAs('Candidate', true);

    let completed = false;

    client.get('/api/v1/test-protected').subscribe({
      next: () => { completed = true; }
    });

    const refresh = http.expectOne(
      '/api/v1/auth/refresh'
    );

    expect(refresh.request.headers.has('Authorization'))
      .toBe(false);

    refresh.flush({
      ...response('Candidate'),
      accessToken: 'rotated-access',
      refreshToken: 'rotated-refresh'
    });

    const request = http.expectOne(
      '/api/v1/test-protected'
    );

    expect(request.request.headers.get('Authorization'))
      .toBe('Bearer rotated-access');

    request.flush({ success: true });

    expect(completed).toBe(true);
    expect(auth.isAuthenticated()).toBe(true);
    expect(sessionStorage.getItem(storageKey))
      .toBe('rotated-refresh');

    expect(navigate).not.toHaveBeenCalled();
  });

  it('redirects to login when the current session refresh times out', () => {
    vi.useFakeTimers();

    loginAs('Employee', true);

    let failure: unknown;

    client.get('/api/v1/test-protected').subscribe({
      error: error => { failure = error; }
    });

    const refresh = http.expectOne(
      '/api/v1/auth/refresh'
    );

    vi.advanceTimersByTime(15000);

    expect(refresh.cancelled).toBe(true);
    expect(failure).toBeInstanceOf(TimeoutError);
    expect(auth.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem(storageKey)).toBeNull();

    http.expectNone('/api/v1/test-protected');

    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('does not clear a newer session after an older request returns 401', () => {
    loginAs('Candidate');

    client.get('/api/v1/test-protected').subscribe({
      error: () => {}
    });

    const oldRequest = http.expectOne(
      '/api/v1/test-protected'
    );

    expect(oldRequest.request.headers.get('Authorization'))
      .toBe('Bearer access-Candidate');

    loginAs('HRManager');

    if (!oldRequest.cancelled) {
      oldRequest.flush(
        {},
        { status: 401, statusText: 'Unauthorized' }
      );
    }

    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.profile()?.role).toBe('HRManager');
    expect(sessionStorage.getItem(storageKey))
      .toBe('refresh-HRManager');

    expect(navigate).not.toHaveBeenCalled();
  });

  it('clears the current session when its protected request returns 401', () => {
    loginAs('CEO');

    client.get('/api/v1/test-protected').subscribe({
      error: () => {}
    });

    http.expectOne('/api/v1/test-protected').flush(
      {},
      { status: 401, statusText: 'Unauthorized' }
    );

    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.profile()).toBeNull();
    expect(sessionStorage.getItem(storageKey)).toBeNull();

    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('never attaches the HR360 access token to external URLs', () => {
    loginAs('HRManager');

    const url = 'https://external.example.test/api/v1/resource';

    client.get(url).subscribe();

    const request = http.expectOne(url);

    expect(request.request.headers.has('Authorization'))
      .toBe(false);

    request.flush({ success: true });

    expect(auth.isAuthenticated()).toBe(true);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('preserves a newer session after an older refresh fails', () => {
    loginAs('Candidate', true);

    client.get('/api/v1/test-protected').subscribe({
      error: () => {}
    });

    const oldRefresh = http.expectOne(
      '/api/v1/auth/refresh'
    );

    loginAs('HRManager');

    if (!oldRefresh.cancelled) {
      oldRefresh.flush(
        {},
        { status: 401, statusText: 'Unauthorized' }
      );
    }

    http.expectNone('/api/v1/test-protected');

    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.profile()?.role).toBe('HRManager');

    expect(sessionStorage.getItem(storageKey))
      .toBe('refresh-HRManager');

    expect(navigate).not.toHaveBeenCalled();
  });

  it('clears the session safely when shared refresh times out', () => {
    vi.useFakeTimers();

    loginAs('Employee', true);

    const failures: unknown[] = [];

    client.get('/api/v1/test-protected-a').subscribe({
      error: error => failures.push(error)
    });

    client.get('/api/v1/test-protected-b').subscribe({
      error: error => failures.push(error)
    });

    const refresh = http.expectOne(
      '/api/v1/auth/refresh'
    );

    vi.advanceTimersByTime(15000);

    expect(refresh.cancelled).toBe(true);
    expect(failures).toHaveLength(2);

    expect(
      failures.every(error => error instanceof TimeoutError)
    ).toBe(true);

    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.profile()).toBeNull();

    expect(sessionStorage.getItem(storageKey))
      .toBeNull();

    http.expectNone('/api/v1/test-protected-a');
    http.expectNone('/api/v1/test-protected-b');
    http.expectNone('/api/v1/auth/refresh');

    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('preserves authentication after a protected request returns 403', () => {
    loginAs('Employee');

    let failure: unknown;

    client.get('/api/v1/test-protected').subscribe({
      error: error => { failure = error; }
    });

    http.expectOne('/api/v1/test-protected').flush(
      {},
      { status: 403, statusText: 'Forbidden' }
    );

    expect(failure).toMatchObject({ status: 403 });
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.profile()?.role).toBe('Employee');

    expect(sessionStorage.getItem(storageKey))
      .toBe('refresh-Employee');

    expect(navigate).not.toHaveBeenCalled();
  });
});
