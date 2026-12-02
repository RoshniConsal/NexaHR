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
    expect(harness.routeNativeElement?.textContent)
      .toContain('Welcome back');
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
});
