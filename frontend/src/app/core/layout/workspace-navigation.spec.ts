import { APP_ROLES } from '../auth/auth.models';
import { accountInitials, navigationForRole, roleLabel } from './workspace-navigation';

describe('Workspace navigation', () => {
  for (const role of APP_ROLES) {
    it(`shows overview for ${role}`, () => {
      expect(navigationForRole(role).some((item) => item.path === '/workspace/overview')).toBe(
        true,
      );
    });
  }

  it('shows public careers for candidates', () => {
    expect(navigationForRole('Candidate').some((item) => item.path === '/careers')).toBe(true);
  });

  it('does not show candidate navigation to staff', () => {
    for (const role of ['CEO', 'HRManager', 'Employee'] as const) {
      expect(navigationForRole(role).some((item) => item.path === '/careers')).toBe(false);
    }
  });

  it('returns no navigation without a profile role', () => {
    expect(navigationForRole(null)).toEqual([]);
  });

  it('formats the HR Manager role', () => {
    expect(roleLabel('HRManager')).toBe('HR Manager');
  });

  it('generates account initials', () => {
    expect(accountInitials('Test User')).toBe('TU');
    expect(accountInitials('  Test   User  ')).toBe('TU');
    expect(accountInitials('')).toBe('HR');
  });
});


describe('Package 1 navigation permissions', () => {
  const commonPaths = [
    '/workspace/dashboard',
    '/workspace/profile',
    '/workspace/notifications',
    '/workspace/administration/company-settings',
    '/workspace/administration/processing-policy',
    '/workspace/support',
  ];

  const hrPaths = [
    '/workspace/administration/accounts',
    '/workspace/administration/invitations',
    '/workspace/administration/departments',
  ];

  for (const role of APP_ROLES) {
    for (const path of commonPaths) {
      it(`shows ${path} for ${role}`, () => {
        expect(
          navigationForRole(role).filter(item => item.path === path)
        ).toHaveLength(1);
      });
    }

    for (const path of hrPaths) {
      it(`enforces ${path} visibility for ${role}`, () => {
        expect(
          navigationForRole(role).some(item => item.path === path)
        ).toBe(role === 'HRManager');
      });
    }

    it(`enforces audit navigation for ${role}`, () => {
      expect(
        navigationForRole(role).some(
          item => item.path === '/workspace/administration/audit-events'
        )
      ).toBe(role === 'CEO' || role === 'HRManager');
    });

    it(`does not expose governance links by role alone for ${role}`, () => {
      const paths = navigationForRole(role).map(item => item.path);

      expect(paths).not.toContain(
        '/workspace/administration/retention-management'
      );

      expect(paths).not.toContain(
        '/workspace/administration/legal-holds'
      );
    });

    it(`has no duplicate visible navigation paths for ${role}`, () => {
      const paths = navigationForRole(role).map(item => item.path);

      expect(new Set(paths).size).toBe(paths.length);
    });
  }
});
