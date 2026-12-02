import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import { routes } from '../../app.routes';
import { AuthService } from '../auth/auth.service';
import { APP_ROLES, AppRole, UserProfile } from '../auth/auth.models';
import { Workspace } from './workspace';

describe('Nested workspace routing', () => {
  const profile = signal<UserProfile | null>(null);
  const authenticated = signal(false);

  function signIn(role: AppRole): void {
    profile.set({
      userId: 'workspace-test-user',
      fullName: 'Workspace Test User',
      email: 'workspace@example.test',
      phoneNumber: null,
      role,
      isActive: true,
      emailConfirmed: true,
    });

    authenticated.set(true);
  }

  beforeEach(() => {
    profile.set(null);
    authenticated.set(false);

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: {
            profile,
            isAuthenticated: authenticated,
            logout: () => of(undefined),
          },
        },
      ],
    });
  });

  for (const role of APP_ROLES) {
    it(`renders nested overview for ${role}`, async () => {
      signIn(role);

      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/workspace', Workspace);

      expect(TestBed.inject(Router).url).toBe('/workspace/overview');

      const content = harness.routeNativeElement?.textContent;

      expect(content).toContain('HR360');
      expect(content).toContain('Your account');
      expect(content).toContain('workspace@example.test');
    });
  }

  it('renders the access denied page', async () => {
    signIn('Candidate');

    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/workspace/access-denied', Workspace);

    expect(harness.routeNativeElement?.textContent).toContain('Access denied');
  });

  it('renders workspace not found for unknown routes', async () => {
    signIn('Employee');

    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/workspace/unknown-page', Workspace);

    expect(harness.routeNativeElement?.textContent).toContain('Page not found');
  });

  it('preserves the workspace shell during navigation', async () => {
    signIn('CEO');

    const harness = await RouterTestingHarness.create();

    const original = await harness.navigateByUrl('/workspace/overview', Workspace);

    const next = await harness.navigateByUrl('/workspace/access-denied', Workspace);

    expect(next).toBe(original);
  });

  it('blocks anonymous direct child route access', async () => {
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/workspace/overview');

    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('blocks child navigation after session loss', async () => {
    signIn('HRManager');

    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/workspace/overview');

    profile.set(null);
    authenticated.set(false);

    await harness.navigateByUrl('/workspace/access-denied');

    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('toggles mobile navigation', async () => {
    signIn('Candidate');

    const harness = await RouterTestingHarness.create();

    const shell = await harness.navigateByUrl('/workspace/overview', Workspace);

    const button = harness.routeNativeElement!.querySelector('.menu-toggle') as HTMLButtonElement;

    expect(shell.mobileOpen()).toBe(false);

    button.click();
    harness.detectChanges();

    expect(shell.mobileOpen()).toBe(true);
    expect(button.getAttribute('aria-expanded')).toBe('true');

    button.click();
    harness.detectChanges();

    expect(shell.mobileOpen()).toBe(false);
  });

  it('closes navigation on Escape', async () => {
    signIn('Employee');

    const harness = await RouterTestingHarness.create();

    const shell = await harness.navigateByUrl('/workspace/overview', Workspace);

    shell.toggleNavigation();
    harness.detectChanges();

    harness.routeNativeElement!.querySelector('.workspace')!.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
      }),
    );

    expect(shell.mobileOpen()).toBe(false);
  });

  it('closes navigation after route changes', async () => {
    signIn('CEO');

    const harness = await RouterTestingHarness.create();

    const shell = await harness.navigateByUrl('/workspace/overview', Workspace);

    shell.toggleNavigation();

    await harness.navigateByUrl('/workspace/access-denied', Workspace);

    expect(shell.mobileOpen()).toBe(false);
    expect(shell.pageTitle()).toBe('Access denied');
  });

  it('renders candidate-specific navigation', async () => {
    signIn('Candidate');

    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/workspace/overview', Workspace);

    const link = harness.routeNativeElement!.querySelector('nav a[href="/careers"]');

    expect(link).not.toBeNull();
  });

  it('preserves the sign-out action', async () => {
    signIn('HRManager');

    const harness = await RouterTestingHarness.create();

    const shell = await harness.navigateByUrl('/workspace/overview', Workspace);

    shell.logout();

    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/login');
  });
});
