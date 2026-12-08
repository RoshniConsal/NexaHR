import { describe, expect, it } from 'vitest';

import {
  businessDateInColombo,
  canClockOut,
} from './attendance.models';

import type {
  AttendanceSessionResponse,
} from './attendance.models';

const session: AttendanceSessionResponse = {
  id: 'attendance-test',
  employeeId: 'employee-test',
  businessDate: '2026-12-03',
  clockInAtUtc: '2026-12-03T03:30:00Z',
  clockOutAtUtc: null,
  location: 'Office',
  calendarPolicyVersionId: 'calendar-test',
  calendarPolicyVersionNumber: 1,
  isWorkingDay: true,
  isLate: false,
  isAttendanceOnApprovedLeave: false,
  isOpen: true,
  createdAtUtc: '2026-12-03T03:30:00Z',
  updatedAtUtc: null,
  rowVersion: 'AAAAAAAAAAE=',
  status: 'ClockedIn',
  isIncomplete: false,
  workedDurationMinutes: null,
};

describe('Attendance models', () => {
  it('uses the Colombo business date', () => {
    expect(
      businessDateInColombo(
        new Date('2026-12-02T20:00:00Z'),
      ),
    ).toBe('2026-12-03');
  });

  it('handles the local midnight boundary', () => {
    expect(
      businessDateInColombo(
        new Date('2026-12-02T18:29:59Z'),
      ),
    ).toBe('2026-12-02');

    expect(
      businessDateInColombo(
        new Date('2026-12-02T18:30:00Z'),
      ),
    ).toBe('2026-12-03');
  });

  it('permits clock-out for an open current session', () => {
    expect(
      canClockOut(session, '2026-12-03'),
    ).toBe(true);
  });

  it('blocks previous-day clock-out', () => {
    expect(
      canClockOut(session, '2026-12-04'),
    ).toBe(false);
  });

  it('blocks incomplete sessions', () => {
    expect(
      canClockOut(
        {
          ...session,
          status: 'Incomplete',
          isIncomplete: true,
        },
        '2026-12-03',
      ),
    ).toBe(false);
  });

  it('blocks closed sessions', () => {
    expect(
      canClockOut(
        {
          ...session,
          isOpen: false,
          status: 'ClockedOut',
          clockOutAtUtc: '2026-12-03T12:00:00Z',
        },
        '2026-12-03',
      ),
    ).toBe(false);
  });

  it('blocks missing concurrency tokens', () => {
    expect(
      canClockOut(
        { ...session, rowVersion: '' },
        '2026-12-03',
      ),
    ).toBe(false);
  });
});
