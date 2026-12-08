import { HttpTestingController } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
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
        provideHttpClient(),
        provideHttpClientTesting(),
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
    it(`renders nested dashboard for ${role}`, async () => {
      signIn(role);

      const harness = await RouterTestingHarness.create();

      await harness.navigateByUrl('/workspace', Workspace);

      expect(TestBed.inject(Router).url).toBe('/workspace/dashboard');

      const content = harness.routeNativeElement?.textContent;

      expect(content).toContain('HR360');
      expect(content).toContain('Dashboard');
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


describe('Workspace header notifications', () => {
  const profile = signal<UserProfile | null>(null);
  const authenticated = signal(false);

  function signIn(role: AppRole): void {
    profile.set({
      userId: 'header-test-user',
      fullName: 'Header Test User',
      email: 'header@example.test',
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
        provideHttpClient(),
        provideHttpClientTesting(),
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

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify({
      ignoreCancelled: true,
    });
  });

  function requestCount() {
    return TestBed.inject(HttpTestingController).expectOne(
      request =>
        request.url === '/api/v1/notifications' &&
        request.params.get('unreadOnly') === 'true' &&
        request.params.get('page') === '1' &&
        request.params.get('pageSize') === '1',
    );
  }

  function response(unreadCount: number) {
    return {
      items: [],
      page: 1,
      pageSize: 1,
      totalCount: unreadCount,
      unreadCount,
    };
  }

  for (const role of APP_ROLES) {
    it(`shows notification and profile links for ${role}`, async () => {
      signIn(role);

      const harness = await RouterTestingHarness.create();
      await harness.navigateByUrl('/workspace/overview', Workspace);

      requestCount().flush(response(0));
      harness.detectChanges();

      const header = harness.routeNativeElement!;

      expect(header.querySelector(
        '.topbar a[href="/workspace/notifications"]'
      )).not.toBeNull();

      expect(header.querySelector(
        '.topbar a[href="/workspace/profile"]'
      )).not.toBeNull();

      expect(header.querySelector('.unread-badge')).toBeNull();
    });
  }

  it('displays the actual backend unread count', async () => {
    signIn('Employee');

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/overview', Workspace);

    requestCount().flush(response(7));
    harness.detectChanges();

    expect(harness.routeNativeElement!
      .querySelector('.unread-badge')?.textContent?.trim()).toBe('7');
  });

  it('caps the visual badge but preserves the accessible count', async () => {
    signIn('CEO');

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/workspace/overview', Workspace);

    requestCount().flush(response(125));
    harness.detectChanges();

    expect(harness.routeNativeElement!
      .querySelector('.unread-badge')?.textContent?.trim()).toBe('99+');

    expect(harness.routeNativeElement!
      .querySelector('.notification-link')
      ?.getAttribute('aria-label')).toBe('Notifications, 125 unread');
  });

  it('does not invent a count when the API fails', async () => {
    signIn('Candidate');

    const harness = await RouterTestingHarness.create();
    const shell = await harness.navigateByUrl('/workspace/overview', Workspace);

    requestCount().flush({}, {
      status: 500,
      statusText: 'Server error',
    });

    harness.detectChanges();

    expect(shell.unreadCount()).toBeNull();
    expect(harness.routeNativeElement!
      .querySelector('.unread-badge')).toBeNull();
  });

  for (const count of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    it(`rejects invalid unread count ${count}`, async () => {
      signIn('HRManager');

      const harness = await RouterTestingHarness.create();
      const shell = await harness.navigateByUrl('/workspace/overview', Workspace);

      requestCount().flush(response(count));
      harness.detectChanges();

      expect(shell.unreadCount()).toBeNull();
    });
  }

  it('clears the unread count after session loss', async () => {
    signIn('Employee');

    const harness = await RouterTestingHarness.create();
    const shell = await harness.navigateByUrl('/workspace/overview', Workspace);

    requestCount().flush(response(9));
    harness.detectChanges();

    expect(shell.unreadCount()).toBe(9);

    profile.set(null);
    authenticated.set(false);
    harness.detectChanges();

    expect(shell.unreadCount()).toBeNull();
    expect(harness.routeNativeElement!
      .querySelector('.notification-link')).toBeNull();
  });

  it('cancels the previous request when the actor changes', async () => {
    signIn('Employee');

    const harness = await RouterTestingHarness.create();
    const shell = await harness.navigateByUrl('/workspace/overview', Workspace);

    const previous = requestCount();

    signIn('CEO');
    harness.detectChanges();

    expect(previous.cancelled).toBe(true);
    expect(shell.unreadCount()).toBeNull();

    requestCount().flush(response(3));
    harness.detectChanges();

    expect(shell.unreadCount()).toBe(3);
  });

  it('refreshes the count after workspace navigation', async () => {
    signIn('CEO');

    const harness = await RouterTestingHarness.create();
    const shell = await harness.navigateByUrl('/workspace/overview', Workspace);

    requestCount().flush(response(4));
    harness.detectChanges();

    await harness.navigateByUrl('/workspace/access-denied', Workspace);

    requestCount().flush(response(2));
    harness.detectChanges();

    expect(shell.unreadCount()).toBe(2);
  });
});
