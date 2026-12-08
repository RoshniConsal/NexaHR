import { describe, expect, it } from 'vitest';

import {
  resolveOwnEmployee,
} from './attendance-identity.models';

import type {
  AttendanceEmployeeIdentity,
} from './attendance-identity.models';

const employee: AttendanceEmployeeIdentity = {
  id: 'employee-1',
  userId: 'user-1',
  employeeNumber: 'EMP-001',
  fullName: 'Test Employee',
  departmentId: 'department-1',
  department: 'Engineering',
  designation: 'Developer',
  employmentType: 'Permanent',
  joiningDate: '2026-01-01',
  workEmail: null,
  workEmailVerifiedAtUtc: null,
  isActive: true,
  rowVersion: 'AAAAAAAAAAE=',
};

describe('Attendance identity resolution', () => {
  it('matches the authenticated user ID', () => {
    expect(
      resolveOwnEmployee([employee], 'user-1'),
    ).toEqual(employee);
  });

  it('supports case-insensitive GUID matching', () => {
    expect(
      resolveOwnEmployee([employee], 'USER-1'),
    ).toEqual(employee);
  });

  it('does not match the employee record ID', () => {
    expect(
      resolveOwnEmployee([employee], 'employee-1'),
    ).toBeNull();
  });

  it('does not match names', () => {
    expect(
      resolveOwnEmployee([employee], 'Test Employee'),
    ).toBeNull();
  });

  it('rejects inactive employees', () => {
    expect(
      resolveOwnEmployee(
        [{ ...employee, isActive: false }],
        'user-1',
      ),
    ).toBeNull();
  });

  it('rejects ambiguous matches', () => {
    expect(
      resolveOwnEmployee(
        [employee, { ...employee, id: 'employee-2' }],
        'user-1',
      ),
    ).toBeNull();
  });

  it('rejects missing employee records', () => {
    expect(
      resolveOwnEmployee([], 'user-1'),
    ).toBeNull();
  });

  it('rejects empty user identities', () => {
    expect(
      resolveOwnEmployee([employee], ''),
    ).toBeNull();
  });
});
