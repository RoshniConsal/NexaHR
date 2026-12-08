import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import {
  describe, expect, it, vi,
} from 'vitest';

import {
  AuthService,
} from '../../../core/auth/auth.service';

import {
  AttendanceApiService,
} from '../attendance/attendance-api.service';

import {
  AttendanceIdentityService,
} from '../attendance/attendance-identity.service';

import {
  AttendanceCorrectionApiService,
} from './attendance-correction-api.service';

import {
  AttendanceCorrections,
} from './attendance-corrections';

const employee = {
  id: 'employee-1',
  userId: 'user-1',
  isActive: true,
  joiningDate: '2020-01-01',
};

async function setup(role: string, linked = true) {
  const api = {
    getCorrections: vi.fn(() => of({
      page: 1,
      pageSize: 20,
      totalCount: 0,
      items: [],
    })),
    createCorrection: vi.fn(),
    getCorrection: vi.fn(),
    decideCorrection: vi.fn(),
  };

  const attendance = {
    getAttendance: vi.fn(() => of({
      page: 1,
      pageSize: 2,
      totalCount: 0,
      items: [],
    })),
  };

  TestBed.configureTestingModule({
    imports: [AttendanceCorrections],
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
        useValue: {
          resolve: vi.fn(async () =>
            linked ? employee : null,
          ),
        },
      },
      {
        provide: AttendanceApiService,
        useValue: attendance,
      },
      {
        provide: AttendanceCorrectionApiService,
        useValue: api,
      },
    ],
  });

  const fixture = TestBed.createComponent(
    AttendanceCorrections,
  );

  fixture.detectChanges();

  await fixture.whenStable();

  await vi.waitFor(() => {
    expect(fixture.componentInstance.loading())
      .toBe(false);
  });

  fixture.detectChanges();

  return {
    fixture,
    component: fixture.componentInstance,
    api,
    attendance,
  };
}

describe('AttendanceCorrections', () => {
  it('loads Employee own history', async () => {
    const { component, api } = await setup('Employee');

    expect(component.scopes()).toEqual(['Own']);

    expect(api.getCorrections).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'Own' }),
    );
  });

  it('allows HR to open approval inbox', async () => {
    const { component, api } = await setup('HRManager');

    await component.changeScope('Inbox');

    expect(api.getCorrections).toHaveBeenLastCalledWith(
      expect.objectContaining({ scope: 'Inbox' }),
    );
  });

  it('loads CEO inbox without own scope', async () => {
    const { component, api } = await setup('CEO');

    expect(component.scopes()).toEqual(['Inbox']);

    expect(api.getCorrections).toHaveBeenCalledWith(
      expect.objectContaining({ scope: 'Inbox' }),
    );
  });

  it('denies Candidate access', async () => {
    const { component, api } = await setup('Candidate');

    expect(component.scopes()).toEqual([]);
    expect(api.getCorrections).not.toHaveBeenCalled();
  });

  it('blocks own requests without linked employee', async () => {
    const { component, api } = await setup('Employee', false);

    expect(component.submitAllowed()).toBe(false);
    expect(api.getCorrections).not.toHaveBeenCalled();
  });

  it('requires original attendance verification', async () => {
    const { component, api } = await setup('Employee');

    await component.submit();

    expect(api.createCorrection).not.toHaveBeenCalled();
  });

  it('scopes original lookup to the linked employee', async () => {
    const { component, attendance } = await setup('HRManager');

    await component.checkOriginal();

    expect(attendance.getAttendance).toHaveBeenCalledWith(
      expect.objectContaining({
        employeeId: 'employee-1',
        fromDate: component.draft().businessDate,
        toDate: component.draft().businessDate,
      }),
    );

    expect(component.submitAllowed()).toBe(true);
  });

  it('invalidates original verification after date change', async () => {
    const { component } = await setup('Employee');

    await component.checkOriginal();

    component.updateDraft('businessDate', '2025-01-01');

    expect(component.checkedDate()).toBe('');
    expect(component.submitAllowed()).toBe(false);
  });

  it('blocks decisions without a verified detail', async () => {
    const { component, api } = await setup('CEO');

    component.chooseDecision('Approved');

    await component.confirmDecision();

    expect(api.decideCorrection).not.toHaveBeenCalled();
  });

  it('renders the correction workspace', async () => {
    const { fixture } = await setup('Employee');

    expect(fixture.nativeElement.textContent)
      .toContain('Attendance corrections');

    expect(fixture.nativeElement.textContent)
      .toContain('Request history');
  });
});
