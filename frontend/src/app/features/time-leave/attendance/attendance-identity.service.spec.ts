import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import {
  AttendanceIdentityService,
} from './attendance-identity.service';

import {
  AttendanceApiService,
} from './attendance-api.service';

const employee = {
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

function result(
  page: number,
  totalCount: number,
  items: typeof employee[],
) {
  return {
    success: true,
    code: 'Success',
    message: 'Success.',
    data: {
      page,
      pageSize: 1,
      totalCount,
      items,
    },
  };
}

function setup() {
  const getEmployeeDirectory = vi.fn();

  TestBed.configureTestingModule({
    providers: [
      {
        provide: AttendanceApiService,
        useValue: { getEmployeeDirectory },
      },
    ],
  });

  return {
    service: TestBed.inject(AttendanceIdentityService),
    getEmployeeDirectory,
  };
}

describe('AttendanceIdentityService', () => {
  it('finds an exact identity on a later page', async () => {
    const { service, getEmployeeDirectory } = setup();

    getEmployeeDirectory
      .mockReturnValueOnce(of(result(1, 2, [
        { ...employee, userId: 'other-user' },
      ])))
      .mockReturnValueOnce(of(result(2, 2, [employee])));

    expect(await service.resolve('user-1'))
      .toEqual(employee);

    expect(getEmployeeDirectory)
      .toHaveBeenNthCalledWith(2, 2, 100);
  });

  it('rejects duplicate matches across pages', async () => {
    const { service, getEmployeeDirectory } = setup();

    getEmployeeDirectory
      .mockReturnValueOnce(of(result(1, 2, [employee])))
      .mockReturnValueOnce(of(result(2, 2, [
        { ...employee, id: 'employee-2' },
      ])));

    expect(await service.resolve('user-1')).toBeNull();
  });

  it('returns null when no linked record exists', async () => {
    const { service, getEmployeeDirectory } = setup();

    getEmployeeDirectory
      .mockReturnValue(of(result(1, 0, [])));

    expect(await service.resolve('user-1')).toBeNull();
  });

  it('rejects incomplete pagination', async () => {
    const { service, getEmployeeDirectory } = setup();

    getEmployeeDirectory
      .mockReturnValue(of(result(1, 2, [])));

    await expect(service.resolve('user-1')).rejects.toThrow();
  });

  it('rejects changing directory totals', async () => {
    const { service, getEmployeeDirectory } = setup();

    getEmployeeDirectory
      .mockReturnValueOnce(of(result(1, 2, [employee])))
      .mockReturnValueOnce(of(result(2, 3, [employee])));

    await expect(service.resolve('user-1')).rejects.toThrow();
  });
});
