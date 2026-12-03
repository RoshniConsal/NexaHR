import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { AttendanceApiService } from './attendance-api.service';
import {
  AttendanceIdentityService,
} from './attendance-identity.service';

import { OwnAttendance } from './own-attendance';

async function setup(
  role = 'HRManager',
  joiningDate = '2020-01-01',
  linked = true,
) {
  const getAttendance = vi.fn().mockReturnValue(of({
    page: 1,
    pageSize: 20,
    totalCount: 0,
    items: [],
  }));

  const clockIn = vi.fn();
  const clockOut = vi.fn();

  const resolve = vi.fn().mockResolvedValue(
    linked
      ? {
          id: 'employee-1',
          userId: 'user-1',
          fullName: 'Test Employee',
          employeeNumber: 'EMP-001',
          department: 'Engineering',
          isActive: true,
          joiningDate,
        }
      : null,
  );

  await TestBed.configureTestingModule({
    imports: [OwnAttendance],
    providers: [
      {
        provide: AuthService,
        useValue: {
          profile: () => ({
            userId: 'user-1',
            role,
            isActive: true,
            emailConfirmed: true,
          }),
        },
      },
      {
        provide: AttendanceIdentityService,
        useValue: { resolve },
      },
      {
        provide: AttendanceApiService,
        useValue: {
          getAttendance,
          clockIn,
          clockOut,
        },
      },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(OwnAttendance);

  fixture.detectChanges();
  await fixture.whenStable();

  await vi.waitFor(() => {
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  fixture.detectChanges();

  return {
    fixture,
    component: fixture.componentInstance,
    getAttendance,
    clockIn,
    clockOut,
    resolve,
  };
}

describe('OwnAttendance', () => {
  it('scopes every HR attendance query to own employee', async () => {
    const { component, getAttendance } = await setup();

    expect(getAttendance).toHaveBeenCalledTimes(2);

    for (const call of getAttendance.mock.calls) {
      expect(call[0].employeeId).toBe('employee-1');
    }

    expect(component.clockInAllowed()).toBe(true);
  });

  it('blocks clock-in before joining', async () => {
    const { component, clockIn } =
      await setup('Employee', '2999-01-01');

    expect(component.clockInAllowed()).toBe(false);

    await component.clockIn();

    expect(clockIn).not.toHaveBeenCalled();
  });

  it('never loads attendance without a linked employee', async () => {
    const { component, getAttendance } =
      await setup('HRManager', '2020-01-01', false);

    expect(getAttendance).not.toHaveBeenCalled();
    expect(component.clockInAllowed()).toBe(false);
  });

  it('rejects Candidate access', async () => {
    const { component, resolve, getAttendance } =
      await setup('Candidate');

    expect(resolve).not.toHaveBeenCalled();
    expect(getAttendance).not.toHaveBeenCalled();
    expect(component.clockInAllowed()).toBe(false);
  });

  it('renders the attendance page', async () => {
    const { fixture } = await setup('Employee');

    expect(fixture.nativeElement.textContent)
      .toContain('My Attendance');

    expect(fixture.nativeElement.textContent)
      .toContain('Attendance history');
  });

  it('blocks clock-out without a current session', async () => {
    const { component, clockOut } = await setup();

    await component.clockOut();

    expect(clockOut).not.toHaveBeenCalled();
  });
});
