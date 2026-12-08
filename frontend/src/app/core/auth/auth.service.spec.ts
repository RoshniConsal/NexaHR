import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController, provideHttpClientTesting
} from '@angular/common/http/testing';
import { AuthService } from './auth.service';
import { APP_ROLES, AppRole, LoginResponse, UserProfile } from './auth.models';

describe('HR360 authentication lifecycle', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  const storageKey = 'hr360.refresh.v1';

  function response(
    role: AppRole = 'Candidate',
    expiresAtUtc = new Date(Date.now() + 600000).toISOString()
  ): LoginResponse {
    return {
      success: true,
      message: 'Login successful.',
      userId: 'test-user-1',
      fullName: 'Test User',
      email: 'person@example.test',
      roles: [role],
      accessToken: 'test-access-1',
      refreshToken: 'test-refresh-1',
      expiresAtUtc
    };
  }

  function profile(role: AppRole = 'Candidate'): UserProfile {
    return {
      userId: 'test-user-1',
      fullName: 'Test User',
      email: 'person@example.test',
      phoneNumber: null,
      role,
      emailConfirmed: true,
      isActive: true
    };
  }

  function loginAs(
    role: AppRole = 'Candidate',
    expiresAtUtc?: string
  ): void {
    auth.login('person@example.test', 'Test-password').subscribe();

    const login = http.expectOne('/api/v1/auth/login');
    expect(login.request.method).toBe('POST');
    login.flush(response(role, expiresAtUtc));

    const me = http.expectOne('/api/v1/me');
    expect(me.request.headers.get('Authorization'))
      .toBe('Bearer test-access-1');
    me.flush(profile(role));
  }

  beforeEach(() => {
    sessionStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });

    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  for (const role of APP_ROLES) {
    it(`accepts ${role} only after matching server profile verification`, () => {
      loginAs(role);

      expect(auth.isAuthenticated()).toBe(true);
      expect(auth.profile()?.role).toBe(role);
      expect(sessionStorage.getItem(storageKey))
        .toBe('test-refresh-1');
    });
  }

  it('rejects a role mismatch between login and current profile', () => {
    let rejected = false;

    auth.login('person@example.test', 'Test-password').subscribe({
      error: () => { rejected = true; }
    });

    http.expectOne('/api/v1/auth/login').flush(response('Candidate'));
    http.expectOne('/api/v1/me').flush(profile('HRManager'));

    expect(rejected).toBe(true);
    expect(auth.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem(storageKey)).toBeNull();
  });

  it('shares one refresh request and stores the rotated refresh token', () => {
    loginAs('Candidate', new Date(Date.now() - 1000).toISOString());

    const received: Array<string | null> = [];
    auth.accessToken().subscribe(value => received.push(value));
    auth.accessToken().subscribe(value => received.push(value));

    const refresh = http.expectOne('/api/v1/auth/refresh');
    expect(refresh.request.body).toEqual({
      refreshToken: 'test-refresh-1'
    });

    refresh.flush({
      ...response(),
      accessToken: 'test-access-2',
      refreshToken: 'test-refresh-2'
    });

    expect(received).toEqual(['test-access-2', 'test-access-2']);
    expect(sessionStorage.getItem(storageKey))
      .toBe('test-refresh-2');

    auth.accessToken().subscribe(value =>
      expect(value).toBe('test-access-2')
    );
    http.expectNone('/api/v1/auth/refresh');
  });

  it('requests server logout and clears local authentication', () => {
    loginAs();
    auth.logout().subscribe();

    const logout = http.expectOne('/api/v1/auth/logout');
    expect(logout.request.method).toBe('POST');
    expect(logout.request.headers.get('Authorization'))
      .toBe('Bearer test-access-1');

    logout.flush(null, { status: 204, statusText: 'No Content' });

    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.profile()).toBeNull();
    expect(sessionStorage.getItem(storageKey)).toBeNull();
  });

  it('restores a saved session only after a new profile check', () => {
    sessionStorage.setItem(storageKey, 'saved-refresh');

    auth.restore().subscribe();

    const refresh = http.expectOne('/api/v1/auth/refresh');
    expect(refresh.request.body).toEqual({
      refreshToken: 'saved-refresh'
    });
    refresh.flush(response());

    expect(auth.isAuthenticated()).toBe(false);
    http.expectOne('/api/v1/me').flush(profile());

    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.profile()?.userId).toBe('test-user-1');
    expect(sessionStorage.getItem(storageKey))
      .toBe('test-refresh-1');
  });

  it('clears a rejected saved session without restoring access', () => {
    sessionStorage.setItem(storageKey, 'revoked-refresh');
    let result: UserProfile | null | undefined;

    auth.restore().subscribe(value => { result = value; });

    http.expectOne('/api/v1/auth/refresh').flush(
      { message: 'Session unavailable.' },
      { status: 401, statusText: 'Unauthorized' }
    );

    expect(result).toBeNull();
    expect(auth.isAuthenticated()).toBe(false);
    expect(sessionStorage.getItem(storageKey)).toBeNull();
    http.expectNone('/api/v1/me');
  });
});
