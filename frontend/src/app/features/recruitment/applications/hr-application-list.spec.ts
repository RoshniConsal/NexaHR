import { signal } from '@angular/core';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject } from 'rxjs';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { AppRole, UserProfile } from '../../../core/auth/auth.models';
import { navigationForRole } from '../../../core/layout/workspace-navigation';

import { ApplicationListItem, ApplicationListResponse } from './application.models';
import { ApplicationService } from './application.service';
import { HrApplicationList } from './hr-application-list';

const HR_ID = '11111111-1111-4111-8111-111111111111';

const record: ApplicationListItem = {
  applicationId: '22222222-2222-4222-8222-222222222222',
  vacancyId: '33333333-3333-4333-8333-333333333333',
  vacancyRevisionId: '44444444-4444-4444-8444-444444444444',
  documentId: '55555555-5555-4555-8555-555555555555',
  candidateUserId: '66666666-6666-4666-8666-666666666666',
  candidateName: 'Sample Candidate',
  jobTitle: 'Software Developer',
  departmentName: 'Engineering',
  stage: 'Applied',
  appliedAtUtc: '2026-12-02T10:00:00Z',
  updatedAtUtc: null,
  rowVersion: 'AAAAAAAAAAE=',
};

function profile(role: AppRole = 'HRManager'): UserProfile {
  return {
    userId: HR_ID,
    fullName: 'Verification User',
    email: 'verification@example.test',
    phoneNumber: null,
    role,
    emailConfirmed: true,
    isActive: true,
  };
}

function response(
  items: ApplicationListItem[] = [record],
  totalCount = items.length,
  page = 1,
): ApplicationListResponse {
  return {
    items,
    totalCount,
    page,
    pageSize: 20,
  };
}

describe('HR application list', () => {
  let fixture: ComponentFixture<HrApplicationList>;
  let component: HrApplicationList;

  let currentProfile: ReturnType<typeof signal<UserProfile | null>>;
  let authenticated: ReturnType<typeof signal<boolean>>;

  let requests: Subject<ApplicationListResponse>[];

  const list = vi.fn();

  beforeEach(() => {
    currentProfile = signal<UserProfile | null>(profile());
    authenticated = signal(true);
    requests = [];

    list.mockReset();

    list.mockImplementation(() => {
      const request = new Subject<ApplicationListResponse>();
      requests.push(request);
      return request.asObservable();
    });

    TestBed.configureTestingModule({
      imports: [HrApplicationList],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            profile: currentProfile,
            isAuthenticated: authenticated,
          },
        },
        {
          provide: ApplicationService,
          useValue: { list },
        },
      ],
    });
  });

  function start(): void {
    fixture = TestBed.createComponent(HrApplicationList);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function deliver(value = response()): void {
    requests.at(-1)!.next(value);
    requests.at(-1)!.complete();
    fixture.detectChanges();
  }

  it('loads the HR application list', () => {
    start();

    expect(list).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
      search: undefined,
      stage: undefined,
    });

    expect(component.loading()).toBe(true);
  });

  it('renders candidate and vacancy information', () => {
    start();
    deliver();

    const text = fixture.nativeElement.textContent;

    expect(text).toContain('Sample Candidate');
    expect(text).toContain('Software Developer');
    expect(text).toContain('Engineering');
    expect(text).toContain('Applied');
  });

  it('renders an empty result state', () => {
    start();
    deliver(response([]));

    expect(fixture.nativeElement.textContent).toContain('No applications found');
  });

  it('trims search and applies the selected stage', () => {
    start();

    component.search.set('  Sample Candidate  ');
    component.stage.set('Applied');
    component.applyFilters();

    expect(list).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      search: 'Sample Candidate',
      stage: 'Applied',
    });
  });

  it('clears active filters', () => {
    start();

    component.search.set('Sample');
    component.stage.set('Applied');
    component.applyFilters();
    component.clearFilters();

    expect(list).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      search: undefined,
      stage: undefined,
    });
  });

  it('rejects an oversized search', () => {
    start();

    component.search.set('x'.repeat(201));
    component.applyFilters();

    expect(list).toHaveBeenCalledTimes(1);
    expect(component.error()).toContain('200');
  });

  it('rejects an invalid stage', () => {
    start();

    component.stage.set('InvalidStage');
    component.applyFilters();

    expect(list).toHaveBeenCalledTimes(1);
    expect(component.error()).toContain('valid application stage');
  });

  it('preserves applied filters when moving between pages', () => {
    start();

    component.search.set('Sample');
    component.stage.set('Applied');
    component.applyFilters();

    deliver(response([record], 25));

    component.next();

    expect(list).toHaveBeenLastCalledWith({
      page: 2,
      pageSize: 20,
      search: 'Sample',
      stage: 'Applied',
    });

    deliver(response([record], 25, 2));

    component.previous();

    expect(component.page()).toBe(1);
  });

  it('does not navigate beyond the last page', () => {
    start();
    deliver();

    component.next();
    component.previous();

    expect(list).toHaveBeenCalledTimes(1);
  });

  it('cancels superseded requests', () => {
    start();

    const first = requests[0];

    component.search.set('Another candidate');
    component.applyFilters();

    expect(first.observed).toBe(false);
    expect(requests.length).toBe(2);
  });

  it('rejects a response with mismatched pagination', () => {
    start();
    deliver(response([record], 1, 2));

    expect(component.items()).toEqual([]);
    expect(component.error()).toContain('could not be verified');
  });

  it('rejects a response missing HR candidate identity', () => {
    start();

    deliver(response([{ ...record, candidateUserId: null }]));

    expect(component.items()).toEqual([]);
    expect(component.error()).toContain('could not be verified');
  });

  it('handles forbidden responses without exposing records', () => {
    start();

    requests[0].error(new HttpErrorResponse({ status: 403 }));

    expect(component.items()).toEqual([]);
    expect(component.error()).toContain('permission');
    expect(component.loading()).toBe(false);
  });

  it('supports retry after a server error', () => {
    start();

    requests[0].error(new HttpErrorResponse({ status: 503 }));

    expect(component.error()).toContain('Unable');

    component.refresh();

    expect(list).toHaveBeenCalledTimes(2);

    deliver();

    expect(component.items()).toEqual([record]);
    expect(component.error()).toBe('');
  });

  it.each<AppRole>(['CEO', 'Candidate', 'Employee'])(
    'does not request HR records for %s',
    (role) => {
      currentProfile.set(profile(role));
      start();

      expect(list).not.toHaveBeenCalled();
      expect(component.hasSession()).toBe(false);
    },
  );

  it('does not request records for an anonymous session', () => {
    authenticated.set(false);
    currentProfile.set(null);
    start();

    expect(list).not.toHaveBeenCalled();
  });

  it('does not request records for an inactive account', () => {
    currentProfile.set({
      ...profile(),
      isActive: false,
    });

    start();

    expect(list).not.toHaveBeenCalled();
  });

  it('does not request records for an unverified account', () => {
    currentProfile.set({
      ...profile(),
      emailConfirmed: false,
    });

    start();

    expect(list).not.toHaveBeenCalled();
  });

  it('clears private records when the session ends', () => {
    start();
    deliver();

    authenticated.set(false);
    currentProfile.set(null);
    fixture.detectChanges();

    expect(component.items()).toEqual([]);
    expect(component.totalCount()).toBe(0);
    expect(fixture.nativeElement.textContent).not.toContain('Sample Candidate');
  });

  it('clears private records when the account changes', () => {
    start();
    deliver();

    currentProfile.set({
      ...profile(),
      userId: '77777777-7777-4777-8777-777777777777',
    });

    fixture.detectChanges();

    expect(component.items()).toEqual([]);
    expect(component.hasSession()).toBe(false);
  });

  it('cancels an active request when destroyed', () => {
    start();

    const request = requests[0];

    fixture.destroy();

    expect(request.observed).toBe(false);
  });
});

describe('HR application navigation', () => {
  const path = '/workspace/recruitment/applications';

  it('shows Applications for HR Manager', () => {
    expect(navigationForRole('HRManager').some((item) => item.path === path)).toBe(true);
  });

  it.each<AppRole>(['CEO', 'Candidate', 'Employee'])('hides Applications for %s', (role) => {
    expect(navigationForRole(role).some((item) => item.path === path)).toBe(false);
  });

  it('hides Applications without a role', () => {
    expect(navigationForRole(null).some((item) => item.path === path)).toBe(false);
  });
});
