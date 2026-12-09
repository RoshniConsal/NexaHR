import { vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController, provideHttpClientTesting
} from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { AuthService } from './core/auth/auth.service';
import { Login } from './core/auth/pages/login';

describe('HR360 sign-in and route protection', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  it('redirects an unauthenticated workspace request to login', async () => {
    const harness = await RouterTestingHarness.create('/workspace');

    expect(TestBed.inject(Router).url).toBe('/login');
    expect(harness.routeNativeElement?.querySelector('#login-title')?.textContent)
      .toBe('Sign in to HR360');
    expect(TestBed.inject(AuthService).isAuthenticated()).toBe(false);
  });

  it('does not send an HTTP request for invalid credentials', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/login', Login);

    page.form.setValue({ email: 'invalid-email', password: '' });
    page.submit();

    expect(page.form.invalid).toBe(true);
    expect(page.busy()).toBe(false);
    http.expectNone('/api/v1/auth/login');
  });


  it('shows a timeout message and releases the sign-in button', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/login', Login);

    vi.useFakeTimers();

    try {
      page.form.setValue({
        email: 'candidate@example.test',
        password: 'Test-password'
      });

      page.submit();

      const request = http.expectOne('/api/v1/auth/login');

      expect(page.busy()).toBe(true);

      vi.advanceTimersByTime(15000);

      expect(request.cancelled).toBe(true);
      expect(page.busy()).toBe(false);

      expect(page.error()).toBe(
        'Sign-in timed out. Please try again shortly.'
      );

      expect(TestBed.inject(AuthService).isAuthenticated())
        .toBe(false);

      expect(TestBed.inject(Router).url).toBe('/login');

      http.expectNone('/api/v1/me');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows a rejected login without opening the workspace', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/login', Login);

    page.form.setValue({
      email: 'candidate@example.test',
      password: 'Wrong-test-password'
    });
    page.submit();

    http.expectOne({
      method: 'POST',
      url: '/api/v1/auth/login'
    }).flush(
      { message: 'Invalid credentials.' },
      { status: 401, statusText: 'Unauthorized' }
    );

    expect(page.error()).toBe('Invalid credentials.');
    expect(page.busy()).toBe(false);
    expect(TestBed.inject(AuthService).isAuthenticated()).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  for (const status of [502, 503, 504]) {
    it(`shows a safe connectivity message for upstream status ${status}`, async () => {
      const harness = await RouterTestingHarness.create();
      const page = await harness.navigateByUrl('/login', Login);

      page.form.setValue({ email: 'candidate@example.test', password: 'Test-password' });
      page.submit();
      http.expectOne('/api/v1/auth/login').flush(
        status === 502 ? 'Synthetic proxy connection error' : { message: 'Synthetic internal proxy diagnostic' },
        { status, statusText: 'Upstream failure' }
      );

      expect(page.error()).toBe('The sign-in service is temporarily unavailable. Please try again shortly.');
      expect(page.busy()).toBe(false);
      expect(TestBed.inject(AuthService).isAuthenticated()).toBe(false);
      expect(TestBed.inject(Router).url).toBe('/login');
    });
  }

  it('preserves the network error message for status zero', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/login', Login);

    page.form.setValue({ email: 'candidate@example.test', password: 'Test-password' });
    page.submit();
    http.expectOne('/api/v1/auth/login').error(new ProgressEvent('error'));

    expect(page.error()).toBe('Unable to connect. Please try again shortly.');
    expect(page.busy()).toBe(false);
  });

  it('preserves the rate limit message', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/login', Login);

    page.form.setValue({ email: 'candidate@example.test', password: 'Test-password' });
    page.submit();
    http.expectOne('/api/v1/auth/login').flush(null, { status: 429, statusText: 'Too Many Requests' });

    expect(page.error()).toBe('Too many attempts. Please wait before trying again.');
    expect(page.busy()).toBe(false);
  });

  it('preserves API account and validation messages', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/login', Login);
    page.form.setValue({ email: 'candidate@example.test', password: 'Test-password' });

    for (const [status, message] of [
      [403, 'Confirm your email before signing in.'],
      [400, 'The sign-in request is invalid.']
    ] as const) {
      page.submit();
      http.expectOne('/api/v1/auth/login').flush({ message }, { status, statusText: 'Request rejected' });
      expect(page.error()).toBe(message);
      expect(page.busy()).toBe(false);
    }
  });
});


describe('HR360 login access navigation', () => {
  beforeEach(() => {
    sessionStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    sessionStorage.clear();
  });

  const links = [
    ['/candidate-signup', 'Candidate Sign Up'],
    ['/forgot-password', 'Forgot password?'],
    ['/resend-verification', 'Resend verification email'],
  ] as const;

  for (const [path, label] of links) {
    it(`shows the ${label} link`, async () => {
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/login', Login);

      const link = harness.routeNativeElement
        ?.querySelector(`a[href="${path}"]`);

      expect(link).not.toBeNull();
      expect(link?.textContent?.trim()).toBe(label);
    });

    it(`opens ${path} without authentication`, async () => {
      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/login', Login);

      await harness.navigateByUrl(path);

      expect(TestBed.inject(Router).url).toBe(path);

      expect(
        TestBed.inject(AuthService).isAuthenticated()
      ).toBe(false);

      TestBed.inject(HttpTestingController)
        .expectNone('/api/v1/auth/login');
    });
  }
});
