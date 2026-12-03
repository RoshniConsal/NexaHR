import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, UserProfile } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { REPORTS_ROUTES } from './reports.routes';

@Component({ template: '' })
class RedirectTarget {}

describe('Reports entry routes', () => {
  const profile = signal<UserProfile | null>(null);

  function signIn(role: AppRole): void {
    profile.set({
      userId: 'feature-test-user',
      fullName: 'Feature Test User',
      email: 'feature@example.test',
      phoneNumber: null,
      role,
      isActive: true,
      emailConfirmed: true,
    });
  }

  beforeEach(() => {
    profile.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(), provideHttpClientTesting(),
        provideRouter([
          { path: 'workspace/reports', children: REPORTS_ROUTES },
          { path: 'workspace/access-denied', component: RedirectTarget },
          { path: 'login', component: RedirectTarget },
        ]),
        {
          provide: AuthService,
          useValue: { profile, isAuthenticated: () => profile() !== null },
        },
      ],
    });
  });

  it('exports only the relative entry route', () => {
    expect(REPORTS_ROUTES.map(({ path, pathMatch }) => ({ path, pathMatch }))).toEqual([
      { path: '', pathMatch: 'full' },
    ]);
  });

  it('redirects anonymous users to login', async () => {
    await RouterTestingHarness.create('/workspace/reports');

    expect(TestBed.inject(Router).url).toBe('/login');
  });

  const allowed: readonly (readonly [AppRole, readonly string[]])[] = [
    ['HRManager', ['Hiring', 'Workforce', 'Attendance', 'Leave']],
    ['CEO', ['Hiring', 'Workforce', 'Attendance', 'Leave']],
  ];

  for (const [role, titles] of allowed) {
    it(`renders the permitted report navigation for ${role} without inactive destinations in the tab order`, async () => {
      signIn(role);
      const harness = await RouterTestingHarness.create('/workspace/reports');
      const page = harness.routeNativeElement!;

      expect(page.querySelector('h1')?.textContent).toBe('Reports & Analytics');
      expect(Array.from(page.querySelectorAll('nav[aria-label="Report type"] button'), (el) => el.textContent?.trim())).toEqual(titles);
      const http = TestBed.inject(HttpTestingController);
      http.expectOne((req) => req.url === '/api/v1/reports/hiring');
      http.expectOne((req) => req.url === '/api/v1/vacancies');
      if (role === 'HRManager') http.expectOne((req) => req.url === '/api/v1/departments');
      http.verify();
    });
  }

  for (const role of ['Candidate', 'Employee'] as const) {
    it(`denies reports access for ${role}`, async () => {
      signIn(role);
      await RouterTestingHarness.create('/workspace/reports');

      expect(TestBed.inject(Router).url).toBe('/workspace/access-denied');
    });
  }

});
