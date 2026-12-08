import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
  Router,
  UrlTree,
  provideRouter,
} from '@angular/router';

import { APP_ROLES, AppRole, UserProfile } from './auth.models';

import { AuthService } from './auth.service';
import { roleGuard } from './role.guard';

describe('Role guard', () => {
  const profile = signal<UserProfile | null>(null);
  const authenticated = signal(false);

  function user(role: AppRole): UserProfile {
    return {
      userId: 'role-guard-test-user',
      fullName: 'Role Guard Test',
      email: 'guard@example.test',
      phoneNumber: null,
      role,
      emailConfirmed: true,
      isActive: true,
    };
  }

  function evaluate(...roles: AppRole[]) {
    return TestBed.runInInjectionContext(() =>
      roleGuard(...roles)({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  }

  function expectRedirect(result: unknown, expected: string): void {
    expect(result).toBeInstanceOf(UrlTree);

    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe(expected);
  }

  beforeEach(() => {
    profile.set(null);
    authenticated.set(false);

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            profile,
            isAuthenticated: authenticated,
          },
        },
      ],
    });
  });

  for (const actualRole of APP_ROLES) {
    for (const requiredRole of APP_ROLES) {
      it(`${actualRole} accessing ${requiredRole} route`, () => {
        profile.set(user(actualRole));
        authenticated.set(true);

        const result = evaluate(requiredRole);

        if (actualRole === requiredRole) {
          expect(result).toBe(true);
        } else {
          expectRedirect(result, '/workspace/access-denied');
        }
      });
    }
  }

  it('redirects anonymous users to login', () => {
    expectRedirect(evaluate('HRManager'), '/login');
  });

  it('rejects missing server profile', () => {
    authenticated.set(true);

    expectRedirect(evaluate('CEO'), '/login');
  });

  it('rejects inactive accounts', () => {
    authenticated.set(true);

    profile.set({
      ...user('HRManager'),
      isActive: false,
    });

    expectRedirect(evaluate('HRManager'), '/login');
  });

  it('rejects unverified accounts', () => {
    authenticated.set(true);

    profile.set({
      ...user('Candidate'),
      emailConfirmed: false,
    });

    expectRedirect(evaluate('Candidate'), '/login');
  });

  it('supports multiple permitted roles', () => {
    authenticated.set(true);

    for (const role of ['CEO', 'HRManager'] as const) {
      profile.set(user(role));

      expect(evaluate('CEO', 'HRManager')).toBe(true);
    }

    profile.set(user('Candidate'));

    expectRedirect(evaluate('CEO', 'HRManager'), '/workspace/access-denied');
  });

  it('denies routes with no permitted roles', () => {
    authenticated.set(true);
    profile.set(user('CEO'));

    expectRedirect(evaluate(), '/workspace/access-denied');
  });

  it('rejects profile without authenticated session', () => {
    profile.set(user('Employee'));

    expectRedirect(evaluate('Employee'), '/login');
  });
});
