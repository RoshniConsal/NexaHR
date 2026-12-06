import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AppRole, UserProfile } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { PEOPLE_ROUTES } from './people.routes';

@Component({ template: '' })
class RedirectTarget {}

describe('People entry routes', () => {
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
        provideRouter([
          { path: 'workspace/people', children: PEOPLE_ROUTES },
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

  it('exports the People entry and relative Interview and Offer routes', () => {
    expect(PEOPLE_ROUTES.map(({ path, pathMatch }) => ({ path, pathMatch }))).toEqual([
      { path: '', pathMatch: 'full' },
      { path: 'interviews', pathMatch: 'full' },
      { path: 'interviews/:interviewId', pathMatch: undefined },
      { path: 'applications/:applicationId/interviews/schedule', pathMatch: undefined },
      { path: 'offers', pathMatch: 'full' },
      { path: 'offers/:offerId', pathMatch: undefined },
      { path: 'applications/:applicationId/offers/issue', pathMatch: undefined },
      { path: 'applications/:applicationId/activation', pathMatch: undefined },
      { path: 'employees', pathMatch: 'full' },
      { path: 'employees/:employeeId', pathMatch: undefined },
      { path: 'onboarding', pathMatch: 'full' },
      { path: 'employees/:employeeId/onboarding', pathMatch: undefined },
      { path: 'policies', pathMatch: 'full' },
      { path: 'policies/new', pathMatch: 'full' },
      { path: 'policies/:policyId/draft', pathMatch: 'full' },
      { path: 'policies/:policyId/publish', pathMatch: 'full' },
      { path: 'policies/:policyId/versions/:version', pathMatch: undefined },
      { path: 'policies/:policyId', pathMatch: undefined },
    ]);
  });

  it('redirects anonymous users to login', async () => {
    await RouterTestingHarness.create('/workspace/people');

    expect(TestBed.inject(Router).url).toBe('/login');
  });

  const allowed: readonly (readonly [AppRole, readonly string[]])[] = [
    ['HRManager', ['Interviews', 'Offers', 'Employee activation', 'Employees', 'Onboarding', 'HR policies']],
    ['Candidate', ['Interviews', 'Offers']],
    ['Employee', ['Interviews', 'Offers', 'Employees', 'Onboarding', 'HR policies']],
    ['CEO', ['Employees', 'HR policies']],
  ];

  for (const [role, titles] of allowed) {
    it(`renders the permitted modules for ${role} without inactive destinations in the tab order`, async () => {
      signIn(role);
      const harness = await RouterTestingHarness.create('/workspace/people');
      const page = harness.routeNativeElement!;
      const hiringLinks = role !== 'CEO';

      expect(page.querySelector('h1')?.textContent).toBe('People');
      expect(Array.from(page.querySelectorAll('h2'), (el) => el.textContent?.trim())).toEqual(titles);
      const activationGuidance = page.querySelector('.activation-guidance');
      if (role === 'HRManager') {
        expect(activationGuidance?.textContent).toContain('eligible accepted offer');
        expect(activationGuidance?.querySelector('a, button')).toBeNull();
      } else {
        expect(activationGuidance).toBeNull();
      }
      expect(Array.from(page.querySelectorAll('a, button, [tabindex]'), (el) => el.getAttribute('href')))
        .toEqual([
          ...(hiringLinks ? ['/workspace/people/interviews', '/workspace/people/offers'] : []),
          ...(role !== 'Candidate' ? ['/workspace/people/employees'] : []),
          ...(role === 'HRManager' || role === 'Employee' ? ['/workspace/people/onboarding'] : []),
          ...(role !== 'Candidate' ? ['/workspace/people/policies'] : []),
        ]);
    });
  }

});
