import { vi } from 'vitest';
import { TimeoutError } from 'rxjs';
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

  describe('bounded authentication requests', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function expectCleared(): void {
      expect(auth.isAuthenticated()).toBe(false);
      expect(auth.profile()).toBeNull();
      expect(sessionStorage.getItem(storageKey)).toBeNull();

      auth.accessToken().subscribe(value => {
        expect(value).toBeNull();
      });
    }

    it('times out an unanswered login request', () => {
      let failure: unknown;

      auth.login(
        'person@example.test',
        'Test-password'
      ).subscribe({
        error: error => { failure = error; }
      });

      const request = http.expectOne('/api/v1/auth/login');

      vi.advanceTimersByTime(14999);
      expect(failure).toBeUndefined();
      expect(request.cancelled).toBe(false);

      vi.advanceTimersByTime(1);

      expect(failure).toBeInstanceOf(TimeoutError);
      expect(request.cancelled).toBe(true);
      expectCleared();

      http.expectNone('/api/v1/me');
      http.expectNone('/api/v1/auth/login');
    });

    it('clears a partial session when profile verification times out', () => {
      let failure: unknown;

      auth.login(
        'person@example.test',
        'Test-password'
      ).subscribe({
        error: error => { failure = error; }
      });

      http.expectOne('/api/v1/auth/login').flush(response());

      const request = http.expectOne('/api/v1/me');

      expect(auth.isAuthenticated()).toBe(false);

      vi.advanceTimersByTime(15000);

      expect(failure).toBeInstanceOf(TimeoutError);
      expect(request.cancelled).toBe(true);
      expectCleared();
    });

    it('allows a new login after a previous login timeout', () => {
      let failure: unknown;

      auth.login(
        'person@example.test',
        'Test-password'
      ).subscribe({
        error: error => { failure = error; }
      });

      http.expectOne('/api/v1/auth/login');

      vi.advanceTimersByTime(15000);

      expect(failure).toBeInstanceOf(TimeoutError);

      loginAs('HRManager');

      expect(auth.isAuthenticated()).toBe(true);
      expect(auth.profile()?.role).toBe('HRManager');
    });

    it('times out one shared refresh without retrying token rotation', () => {
      loginAs(
        'Candidate',
        new Date(Date.now() - 1000).toISOString()
      );

      const failures: unknown[] = [];

      auth.accessToken().subscribe({
        error: error => failures.push(error)
      });

      auth.accessToken().subscribe({
        error: error => failures.push(error)
      });

      const request = http.expectOne('/api/v1/auth/refresh');

      vi.advanceTimersByTime(15000);

      expect(failures).toHaveLength(2);

      for (const failure of failures) {
        expect(failure).toBeInstanceOf(TimeoutError);
      }

      expect(request.cancelled).toBe(true);
      expectCleared();

      http.expectNone('/api/v1/auth/refresh');
    });

    it('allows a new session and refresh after a refresh timeout', () => {
      loginAs(
        'Candidate',
        new Date(Date.now() - 1000).toISOString()
      );

      let failure: unknown;

      auth.accessToken().subscribe({
        error: error => { failure = error; }
      });

      http.expectOne('/api/v1/auth/refresh');

      vi.advanceTimersByTime(15000);

      expect(failure).toBeInstanceOf(TimeoutError);

      loginAs(
        'Candidate',
        new Date(Date.now() - 1000).toISOString()
      );

      let token: string | null = null;

      auth.accessToken().subscribe(value => {
        token = value;
      });

      http.expectOne('/api/v1/auth/refresh').flush({
        ...response(),
        accessToken: 'test-access-2',
        refreshToken: 'test-refresh-2'
      });

      expect(token).toBe('test-access-2');

      expect(sessionStorage.getItem(storageKey))
        .toBe('test-refresh-2');
    });

    it('clears local authentication when server logout times out', () => {
      loginAs();

      let failure: unknown;
      let completed = false;

      auth.logout().subscribe({
        error: error => { failure = error; },
        complete: () => { completed = true; }
      });

      const request = http.expectOne('/api/v1/auth/logout');

      vi.advanceTimersByTime(15000);

      expect(failure).toBeInstanceOf(TimeoutError);
      expect(completed).toBe(false);
      expect(request.cancelled).toBe(true);
      expectCleared();
    });

    it('does not confirm logout when its required refresh times out', () => {
      loginAs(
        'Candidate',
        new Date(Date.now() - 1000).toISOString()
      );

      let failure: unknown;
      let completed = false;

      auth.logout().subscribe({
        error: error => { failure = error; },
        complete: () => { completed = true; }
      });

      const request = http.expectOne('/api/v1/auth/refresh');

      vi.advanceTimersByTime(15000);

      expect(failure).toBeInstanceOf(TimeoutError);
      expect(completed).toBe(false);
      expect(request.cancelled).toBe(true);

      http.expectNone('/api/v1/auth/logout');

      expectCleared();
    });

    it('clears an unanswered stored-session refresh', () => {
      sessionStorage.setItem(storageKey, 'stored-refresh');

      const received: Array<UserProfile | null> = [];

      auth.restore().subscribe(value => received.push(value));

      const request = http.expectOne('/api/v1/auth/refresh');

      vi.advanceTimersByTime(15000);

      expect(received).toEqual([null]);
      expect(request.cancelled).toBe(true);
      expectCleared();

      http.expectNone('/api/v1/me');
    });

    it('clears a restored session when its profile check times out', () => {
      sessionStorage.setItem(storageKey, 'stored-refresh');

      const received: Array<UserProfile | null> = [];

      auth.restore().subscribe(value => received.push(value));

      http.expectOne('/api/v1/auth/refresh').flush(response());

      const request = http.expectOne('/api/v1/me');

      vi.advanceTimersByTime(15000);

      expect(received).toEqual([null]);
      expect(request.cancelled).toBe(true);
      expectCleared();
    });
  });

  describe('session operation isolation', () => {
    it('does not allow an older login to replace a newer session', () => {
      auth.login(
        'old@example.test',
        'Test-password'
      ).subscribe({ error: () => {} });

      const oldLogin = http.expectOne('/api/v1/auth/login');

      loginAs('HRManager');

      if (!oldLogin.cancelled) {
        oldLogin.flush({
          ...response('Candidate'),
          accessToken: 'old-access',
          refreshToken: 'old-refresh'
        });

        const oldProfile = http.match('/api/v1/me');

        for (const request of oldProfile) {
          if (!request.cancelled) {
            request.flush(profile('Candidate'));
          }
        }
      }

      expect(auth.profile()?.role).toBe('HRManager');

      expect(sessionStorage.getItem(storageKey))
        .toBe('test-refresh-1');
    });

    it('does not clear a newer session when an older login fails', () => {
      auth.login(
        'old@example.test',
        'Test-password'
      ).subscribe({ error: () => {} });

      const oldLogin = http.expectOne('/api/v1/auth/login');

      loginAs('CEO');

      if (!oldLogin.cancelled) {
        oldLogin.flush(
          { message: 'Invalid credentials.' },
          { status: 401, statusText: 'Unauthorized' }
        );
      }

      expect(auth.isAuthenticated()).toBe(true);
      expect(auth.profile()?.role).toBe('CEO');

      expect(sessionStorage.getItem(storageKey))
        .toBe('test-refresh-1');
    });

    it('does not clear a newer session when an older logout completes', () => {
      loginAs('Candidate');

      auth.logout().subscribe({ error: () => {} });

      const oldLogout = http.expectOne('/api/v1/auth/logout');

      loginAs('HRManager');

      if (!oldLogout.cancelled) {
        oldLogout.flush(
          null,
          { status: 204, statusText: 'No Content' }
        );
      }

      expect(auth.isAuthenticated()).toBe(true);
      expect(auth.profile()?.role).toBe('HRManager');

      expect(sessionStorage.getItem(storageKey))
        .toBe('test-refresh-1');
    });

    it('does not retain partial authentication after login cancellation', () => {
      const subscription = auth.login(
        'person@example.test',
        'Test-password'
      ).subscribe({ error: () => {} });

      http.expectOne('/api/v1/auth/login').flush(response());

      const request = http.expectOne('/api/v1/me');

      subscription.unsubscribe();

      expect(request.cancelled).toBe(true);
      expect(auth.isAuthenticated()).toBe(false);
      expect(auth.profile()).toBeNull();

      let token: string | null | undefined;

      auth.accessToken().subscribe(value => {
        token = value;
      });

      expect(token).toBeNull();

      expect(sessionStorage.getItem(storageKey))
        .toBeNull();
    });

    it('does not reuse an older refresh for a newer session', () => {
      const expired = new Date(
        Date.now() - 1000
      ).toISOString();

      loginAs('Candidate', expired);

      auth.accessToken().subscribe({ error: () => {} });

      const oldRefresh = http.expectOne(
        '/api/v1/auth/refresh'
      );

      loginAs('HRManager', expired);

      let received: string | null = null;

      auth.accessToken().subscribe({
        next: value => { received = value; },
        error: () => {}
      });

      const newRefresh = http.match(
        '/api/v1/auth/refresh'
      );

      for (const request of newRefresh) {
        if (!request.cancelled) {
          request.flush({
            ...response('HRManager'),
            accessToken: 'new-access',
            refreshToken: 'new-refresh'
          });
        }
      }

      if (!oldRefresh.cancelled) {
        oldRefresh.flush({
          ...response('Candidate'),
          accessToken: 'old-access',
          refreshToken: 'old-refresh'
        });
      }

      expect(newRefresh).toHaveLength(1);
      expect(received).toBe('new-access');
      expect(auth.profile()?.role).toBe('HRManager');

      expect(sessionStorage.getItem(storageKey))
        .toBe('new-refresh');
    });
  });

  describe('restore and refresh operation isolation', () => {
    it('does not overwrite a newer login with an older restore response', () => {
      sessionStorage.setItem(storageKey, 'stored-refresh');

      auth.restore().subscribe({ error: () => {} });

      const oldRestore = http.expectOne('/api/v1/auth/refresh');

      loginAs('CEO');

      if (!oldRestore.cancelled) {
        oldRestore.flush({
          ...response('Candidate'),
          accessToken: 'old-access',
          refreshToken: 'old-refresh'
        });

        for (const request of http.match('/api/v1/me')) {
          if (!request.cancelled) {
            request.flush(profile('Candidate'));
          }
        }
      }

      expect(auth.isAuthenticated()).toBe(true);
      expect(auth.profile()?.role).toBe('CEO');

      expect(sessionStorage.getItem(storageKey))
        .toBe('test-refresh-1');
    });

    it('does not clear a newer login when an older restore fails', () => {
      sessionStorage.setItem(storageKey, 'stored-refresh');

      auth.restore().subscribe({ error: () => {} });

      const oldRestore = http.expectOne('/api/v1/auth/refresh');

      loginAs('HRManager');

      if (!oldRestore.cancelled) {
        oldRestore.flush(
          { message: 'Session unavailable.' },
          { status: 401, statusText: 'Unauthorized' }
        );
      }

      expect(auth.isAuthenticated()).toBe(true);
      expect(auth.profile()?.role).toBe('HRManager');

      expect(sessionStorage.getItem(storageKey))
        .toBe('test-refresh-1');
    });

    it('does not retain an access token after restore cancellation', () => {
      sessionStorage.setItem(storageKey, 'stored-refresh');

      const subscription = auth.restore().subscribe({
        error: () => {}
      });

      http.expectOne('/api/v1/auth/refresh')
        .flush(response());

      const request = http.expectOne('/api/v1/me');

      subscription.unsubscribe();

      expect(request.cancelled).toBe(true);
      expect(auth.isAuthenticated()).toBe(false);
      expect(auth.profile()).toBeNull();

      let token: string | null | undefined;

      auth.accessToken().subscribe(value => {
        token = value;
      });

      expect(token).toBeNull();

      expect(sessionStorage.getItem(storageKey))
        .toBeNull();
    });

    it('preserves a newer shared refresh when an older refresh completes', () => {
      const expired = new Date(
        Date.now() - 1000
      ).toISOString();

      loginAs('Candidate', expired);

      auth.accessToken().subscribe({ error: () => {} });

      const oldRefresh = http.expectOne(
        '/api/v1/auth/refresh'
      );

      loginAs('HRManager', expired);

      const received: Array<string | null> = [];

      auth.accessToken().subscribe({
        next: value => received.push(value),
        error: () => {}
      });

      const newRefresh = http.expectOne(
        '/api/v1/auth/refresh'
      );

      if (!oldRefresh.cancelled) {
        oldRefresh.flush({
          ...response('Candidate'),
          accessToken: 'old-access',
          refreshToken: 'old-refresh'
        });
      }

      auth.accessToken().subscribe({
        next: value => received.push(value),
        error: () => {}
      });

      const duplicates = http.match(
        '/api/v1/auth/refresh'
      );

      for (const request of duplicates) {
        if (!request.cancelled) {
          request.flush(
            {},
            { status: 400, statusText: 'Bad Request' }
          );
        }
      }

      if (!newRefresh.cancelled) {
        newRefresh.flush({
          ...response('HRManager'),
          accessToken: 'new-access',
          refreshToken: 'new-refresh'
        });
      }

      expect(duplicates).toHaveLength(0);

      expect(received).toEqual([
        'new-access',
        'new-access'
      ]);

      expect(auth.profile()?.role).toBe('HRManager');

      expect(sessionStorage.getItem(storageKey))
        .toBe('new-refresh');
    });
  });
});
