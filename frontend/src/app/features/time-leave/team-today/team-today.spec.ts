import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { TeamTodayApiService } from './team-today-api.service';
import { TeamToday } from './team-today';

import type {
  TeamTodayResponse,
} from './team-today.models';

const response: TeamTodayResponse = {
  businessDate: '2026-12-03',
  businessTimeZone: 'Asia/Colombo',
  calendarPolicyVersionId: 'calendar-1',
  calendarPolicyVersionNumber: 1,
  counts: {
    totalEmployees: 0,
    clockedIn: 0,
    clockedOut: 0,
    onApprovedLeave: 0,
    notClockedIn: 0,
    nonWorkingDay: 0,
    lateCount: 0,
    attendanceExceptionCount: 0,
  },
  page: 1,
  pageSize: 20,
  totalCount: 0,
  members: [],
  refreshedAtUtc: '2026-12-03T08:00:00Z',
};

async function setup(role = 'HRManager') {
  const getTeamToday = vi.fn().mockReturnValue(of(response));

  await TestBed.configureTestingModule({
    imports: [TeamToday],
    providers: [
      {
        provide: AuthService,
        useValue: {
          profile: () => ({
            role,
            userId: 'user-1',
            isActive: true,
            emailConfirmed: true,
          }),
        },
      },
      {
        provide: TeamTodayApiService,
        useValue: { getTeamToday },
      },
    ],
  }).compileComponents();

  const fixture = TestBed.createComponent(TeamToday);

  fixture.detectChanges();

  await vi.waitFor(() => {
    expect(fixture.componentInstance.loading()).toBe(false);
  });

  fixture.detectChanges();

  return {
    fixture,
    component: fixture.componentInstance,
    getTeamToday,
  };
}

describe('TeamToday', () => {
  it('loads server data for HR Manager', async () => {
    const { component, getTeamToday } = await setup();

    expect(getTeamToday).toHaveBeenCalledTimes(1);
    expect(component.visibleResult()).toEqual(response);
  });

  for (const role of ['Employee', 'CEO', 'Candidate']) {
    it(`blocks ${role} access`, async () => {
      const { component, getTeamToday } = await setup(role);

      expect(getTeamToday).not.toHaveBeenCalled();
      expect(component.visibleResult()).toBeNull();
    });
  }

  it('uses backend counts rather than page counts', async () => {
    const { component } = await setup();

    component.result.set({
      ...response,
      totalCount: 50,
      counts: {
        ...response.counts,
        totalEmployees: 50,
        clockedIn: 50,
      },
    });

    expect(component.metrics()[0].value).toBe(50);
    expect(component.metrics()[1].value).toBe(50);
  });

  it('submits search and status filters', async () => {
    const { component, getTeamToday } = await setup();

    component.search.set('EMP-001');
    component.status.set('ClockedIn');

    await component.applyFilters();

    expect(getTeamToday).toHaveBeenLastCalledWith({
      search: 'EMP-001',
      status: 'ClockedIn',
      page: 1,
      pageSize: 20,
    });
  });

  it('does not show fake counts after a server error', async () => {
    const { component, getTeamToday } = await setup();

    getTeamToday.mockReturnValueOnce(
      throwError(() => ({
        status: 503,
        error: { message: 'Server unavailable' },
      })),
    );

    await component.refresh();

    expect(component.visibleResult()).toBeNull();
    expect(component.metrics()).toEqual([]);
    expect(component.error()).toBe('Server unavailable');
  });

  it('renders the empty state', async () => {
    const { fixture } = await setup();

    expect(fixture.nativeElement.textContent)
      .toContain('No employees match your filters.');
  });
});
