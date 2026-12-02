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
