import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import {
  ComponentFixture,
  TestBed,
} from '@angular/core/testing';

import {
  EMPTY,
  of,
  Subject,
  throwError,
} from 'rxjs';

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { Dashboard } from './dashboard';

import {
  ROLE_METRICS,
} from './dashboard-metrics';

import {
  ROLE_ACTIONS,
} from './dashboard-actions';

import {
  AuthService,
} from '../../../../core/auth/auth.service';

import type {
  AppRole,
  UserProfile,
} from '../../../../core/auth/auth.models';

import {
  DashboardApiService,
} from '../../services/dashboard-api.service';

import type {
  DashboardMetric,
  DashboardResponse,
  PendingActionsResponse,
} from '../../models/dashboard.models';

describe('Dashboard', () => {
  const generatedAtUtc = '2026-12-02T10:00:00Z';

  const user: UserProfile = {
    userId: '11111111-1111-4111-8111-111111111111',
    fullName: 'Test User',
    email: 'user@example.test',
    phoneNumber: null,
    role: 'CEO',
    emailConfirmed: true,
    isActive: true,
  };

  let fixture: ComponentFixture<Dashboard>;
  let component: Dashboard;

  let profile: ReturnType<
    typeof signal<UserProfile | null>
  >;

  const api = {
    getDashboard: vi.fn(),
    getPendingActions: vi.fn(),
  };

  function dashboard(
    role: AppRole = 'CEO',
    overrides: Partial<DashboardResponse> = {},
  ): DashboardResponse {
    return {
      role,
      generatedAtUtc,
      isPartial: false,
      metrics: ROLE_METRICS[role].map(item => ({
        key: item.key,
        label: item.label,
        value: 4,
        status: 'available',
      })),
      pendingIntegrations: [],
      ...overrides,
    };
  }

  function pending(
    role: AppRole = 'CEO',
    overrides: Partial<PendingActionsResponse> = {},
  ): PendingActionsResponse {
    const actions = ROLE_ACTIONS[role].map(item => ({
      key: item.key,
      label: item.label,
      count: 2,
      status: 'available',
      deepLink: null,
    }));

    return {
      role,
      generatedAtUtc,
      isPartial: false,
      totalPendingActions: actions.length * 2,
      actions,
      pendingIntegrations: [],
      ...overrides,
    };
  }

  function fail(status: number) {
    return throwError(() =>
      new HttpErrorResponse({
        status,
        statusText: 'Request failed',
      }),
    );
  }

  function render(): void {
    fixture.detectChanges();
  }

  function text(): string {
    return fixture.nativeElement.textContent;
  }

  beforeEach(async () => {
    vi.resetAllMocks();

    profile = signal<UserProfile | null>(user);

    api.getDashboard.mockReturnValue(of(dashboard()));

    api.getPendingActions.mockReturnValue(of(pending()));

    await TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: { profile },
        },
        {
          provide: DashboardApiService,
          useValue: api,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Dashboard);
    component = fixture.componentInstance;

    render();
  });

  it('creates the dashboard', () => {
    expect(component).toBeTruthy();
  });

  it('loads both endpoints automatically', () => {
    expect(api.getDashboard).toHaveBeenCalledTimes(1);

    expect(api.getPendingActions)
      .toHaveBeenCalledTimes(1);
  });

  it('does not send a client-selected role or actor', () => {
    expect(api.getDashboard).toHaveBeenCalledWith();

    expect(api.getPendingActions)
      .toHaveBeenCalledWith();
  });

  it('displays the signed-in user name', () => {
    expect(text()).toContain(user.fullName);
  });

  it.each([
    'CEO',
    'HRManager',
    'Employee',
    'Candidate',
  ] as const)(
    'displays only authorized definitions for %s',
    role => {
      api.getDashboard.mockReturnValue(
        of(dashboard(role)),
      );

      api.getPendingActions.mockReturnValue(
        of(pending(role)),
      );

      profile.set({ ...user, role });

      render();

      expect(component.data()?.role).toBe(role);

      expect(component.pendingData()?.role).toBe(role);

      expect(
        component.metrics().map(item => item.key),
      ).toEqual(
        ROLE_METRICS[role].map(item => item.key),
      );

      expect(
        component.pendingActions().map(item => item.key),
      ).toEqual(
        ROLE_ACTIONS[role].map(item => item.key),
      );
    },
  );

  it('renders backend metric values', () => {
    expect(component.metrics().length).toBe(5);

    expect(
      component.metrics().every(item => item.value === 4),
    ).toBe(true);

    expect(
      fixture.nativeElement.querySelector('.metric-value')
        .textContent.trim(),
    ).toBe('4');
  });

  it('preserves a genuine zero metric', () => {
    const metric = dashboard().metrics[0];

    api.getDashboard.mockReturnValue(
      of(dashboard('CEO', {
        metrics: [{ ...metric, value: 0 }],
      })),
    );

    component.load();
    render();

    expect(component.metrics()[0].value).toBe(0);

    expect(
      fixture.nativeElement.querySelector('.metric-value')
        .textContent.trim(),
    ).toBe('0');
  });

  it('does not fabricate missing metrics', () => {
    api.getDashboard.mockReturnValue(
      of(dashboard('CEO', { metrics: [] })),
    );

    component.load();
    render();

    expect(component.metrics()).toEqual([]);

    expect(text()).toContain(
      'No dashboard metrics are available.',
    );
  });

  it('renders unavailable metrics without fake zero', () => {
    api.getDashboard.mockReturnValue(
      of(dashboard('CEO', {
        isPartial: true,
        metrics: [{
          key: 'jira_project_tasks',
          label: 'Jira project tasks',
          value: null,
          status: 'unavailable',
        }],
        pendingIntegrations: ['Jira'],
      })),
    );

    component.load();
    render();

    expect(component.metrics()[0].value).toBeNull();

    expect(text()).toContain('Unavailable');

    expect(text()).toContain('Partial dashboard data');

    expect(text()).toContain('Jira');
  });

  it('labels stale cached data', () => {
    api.getDashboard.mockReturnValue(
      of(dashboard('CEO', {
        isPartial: true,
        metrics: [{
          key: 'jira_project_tasks',
          label: 'Jira project tasks',
          value: 12,
          status: 'stale',
        }],
        pendingIntegrations: ['Jira'],
      })),
    );

    component.load();
    render();

    expect(component.metrics()[0].value).toBe(12);

    expect(text()).toContain(
      'Cached data may be outdated.',
    );
  });

  it('rejects another role dashboard response', () => {
    api.getDashboard.mockReturnValue(
      of(dashboard('Employee')),
    );

    component.load();
    render();

    expect(component.data()).toBeNull();

    expect(component.metrics()).toEqual([]);

    expect(component.error()).toBeTruthy();
  });

  it('rejects unauthorized metric keys', () => {
    api.getDashboard.mockReturnValue(
      of(dashboard('CEO', {
        metrics: [{
          key: 'my_applications',
          label: 'Applications',
          value: 9,
          status: 'available',
        }],
      })),
    );

    component.load();
    render();

    expect(component.data()).toBeNull();

    expect(component.error()).toBeTruthy();
  });

  it('rejects duplicate metric keys', () => {
    const metric = dashboard().metrics[0];

    api.getDashboard.mockReturnValue(
      of(dashboard('CEO', {
        metrics: [metric, metric],
      })),
    );

    component.load();

    expect(component.data()).toBeNull();

    expect(component.error()).toBeTruthy();
  });

  it.each([
    -1,
    1.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    '5',
    null,
  ])('rejects invalid available metric value %s', value => {
    const metric = dashboard().metrics[0];

    api.getDashboard.mockReturnValue(
      of(dashboard('CEO', {
        metrics: [{
          ...metric,
          value: value as number,
        }],
      })),
    );

    component.load();

    expect(component.data()).toBeNull();

    expect(component.error()).toBeTruthy();
  });

  it('rejects an invalid metric status', () => {
    const metric: DashboardMetric = {
      ...dashboard().metrics[0],
      status: 'unknown',
    };

    api.getDashboard.mockReturnValue(
      of(dashboard('CEO', { metrics: [metric] })),
    );

    component.load();

    expect(component.data()).toBeNull();

    expect(component.error()).toBeTruthy();
  });

  it('rejects unavailable metrics containing numbers', () => {
    api.getDashboard.mockReturnValue(
      of(dashboard('CEO', {
        metrics: [{
          ...dashboard().metrics[0],
          status: 'unavailable',
          value: 0,
        }],
      })),
    );

    component.load();

    expect(component.data()).toBeNull();

    expect(component.error()).toBeTruthy();
  });

  it('rejects invalid dashboard timestamps', () => {
    api.getDashboard.mockReturnValue(
      of(dashboard('CEO', {
        generatedAtUtc: 'invalid',
      })),
    );

    component.load();

    expect(component.data()).toBeNull();

    expect(component.error()).toBeTruthy();
  });

  it('rejects malformed dashboard responses', () => {
    api.getDashboard.mockReturnValue(of(null));

    component.load();

    expect(component.data()).toBeNull();

    expect(component.error()).toBeTruthy();
  });

  it('renders actual pending action counts', () => {
    expect(component.totalPendingActions()).toBe(6);

    expect(component.pendingActions()).toHaveLength(3);

    expect(
      component.pendingActions().every(
        item => item.count === 2,
      ),
    ).toBe(true);
  });

  it('preserves zero pending actions', () => {
    api.getPendingActions.mockReturnValue(
      of(pending('CEO', {
        actions: [],
        totalPendingActions: 0,
      })),
    );

    component.loadPendingActions();
    render();

    expect(component.totalPendingActions()).toBe(0);

    expect(component.pendingActions()).toEqual([]);

    expect(text()).toContain(
      'No pending action information is available.',
    );
  });

  it('preserves unavailable partial action counts', () => {
    api.getPendingActions.mockReturnValue(
      of(pending('CEO', {
        isPartial: true,
        totalPendingActions: null,
        actions: [{
          key: 'vacancy_approvals',
          label: 'Vacancy approvals',
          count: null,
          status: 'unavailable',
          deepLink: null,
        }],
      })),
    );

    component.loadPendingActions();
    render();

    expect(component.totalPendingActions()).toBeNull();

    expect(component.pendingActions()[0].count).toBeNull();

    expect(text()).toContain('Partial pending action data');

    expect(text()).toContain('Unavailable');
  });

  it('rejects another role pending action response', () => {
    api.getPendingActions.mockReturnValue(
      of(pending('Candidate')),
    );

    component.loadPendingActions();

    expect(component.pendingData()).toBeNull();

    expect(component.pendingActions()).toEqual([]);

    expect(component.pendingError()).toBeTruthy();
  });

  it('rejects an inconsistent pending total', () => {
    api.getPendingActions.mockReturnValue(
      of(pending('CEO', {
        totalPendingActions: 999,
      })),
    );

    component.loadPendingActions();

    expect(component.pendingData()).toBeNull();

    expect(component.pendingError()).toBeTruthy();
  });

  it('links pending actions to the existing role destinations', () => {
    const links = Array.from(
      fixture.nativeElement.querySelectorAll('.pending-panel a') as NodeListOf<HTMLAnchorElement>,
      link => link.getAttribute('href'),
    );

    expect(links).toEqual([
      '/workspace/recruitment/vacancies',
      '/workspace/time-leave/leave-approvals',
      '/workspace/time-leave/attendance-corrections',
    ]);
  });

  it('does not render arbitrary backend deep links', () => {
    const original = pending();

    api.getPendingActions.mockReturnValue(
      of(pending('CEO', {
        actions: original.actions.map(item => ({
          ...item,
          deepLink: 'javascript:alert(1)',
        })),
      })),
    );

    component.loadPendingActions();
    render();

    expect(
      fixture.nativeElement.querySelector(
        '.pending-panel a',
      ),
    ).toBeNull();

    expect(text()).not.toContain('javascript:alert(1)');
  });

  it.each([0, 401, 403, 429, 500])(
    'handles dashboard HTTP failure %s',
    status => {
      api.getDashboard.mockReturnValue(fail(status));

      component.load();
      render();

      expect(component.loading()).toBe(false);

      expect(component.data()).toBeNull();

      expect(component.error()).toBeTruthy();

      expect(component.pendingData()).not.toBeNull();
    },
  );

  it.each([0, 401, 403, 429, 500])(
    'handles pending action HTTP failure %s',
    status => {
      api.getPendingActions.mockReturnValue(
        fail(status),
      );

      component.loadPendingActions();
      render();

      expect(component.pendingLoading()).toBe(false);

      expect(component.pendingData()).toBeNull();

      expect(component.pendingError()).toBeTruthy();

      expect(component.data()).not.toBeNull();
    },
  );

  it('handles an empty dashboard observable', () => {
    api.getDashboard.mockReturnValue(EMPTY);

    component.load();

    expect(component.loading()).toBe(false);

    expect(component.data()).toBeNull();

    expect(component.error()).toBeTruthy();
  });

  it('handles an empty pending action observable', () => {
    api.getPendingActions.mockReturnValue(EMPTY);

    component.loadPendingActions();

    expect(component.pendingLoading()).toBe(false);

    expect(component.pendingData()).toBeNull();

    expect(component.pendingError()).toBeTruthy();
  });

  it('retries dashboard without reloading pending actions', () => {
    api.getDashboard.mockReturnValue(fail(500));

    component.load();

    api.getDashboard.mockReturnValue(of(dashboard()));

    component.load();
    render();

    expect(component.error()).toBe('');

    expect(component.data()).not.toBeNull();

    expect(api.getPendingActions)
      .toHaveBeenCalledTimes(1);
  });

  it('retries pending actions independently', () => {
    api.getPendingActions.mockReturnValue(fail(500));

    component.loadPendingActions();

    api.getPendingActions.mockReturnValue(of(pending()));

    component.loadPendingActions();
    render();

    expect(component.pendingError()).toBe('');

    expect(component.pendingData()).not.toBeNull();

    expect(api.getDashboard).toHaveBeenCalledTimes(1);
  });

  it('refreshes both endpoints', () => {
    component.refreshAll();

    expect(api.getDashboard).toHaveBeenCalledTimes(2);

    expect(api.getPendingActions)
      .toHaveBeenCalledTimes(2);
  });

  it('blocks duplicate dashboard requests while loading', () => {
    const request = new Subject<DashboardResponse>();

    api.getDashboard.mockReturnValue(request);

    component.load();
    component.load();

    render();

    expect(component.loading()).toBe(true);

    expect(api.getDashboard).toHaveBeenCalledTimes(2);

    expect(text()).toContain(
      'Loading your dashboard...',
    );

    request.next(dashboard());
    request.complete();

    expect(component.loading()).toBe(false);
  });

  it('blocks duplicate pending requests while loading', () => {
    const request =
      new Subject<PendingActionsResponse>();

    api.getPendingActions.mockReturnValue(request);

    component.loadPendingActions();
    component.loadPendingActions();

    render();

    expect(component.pendingLoading()).toBe(true);

    expect(api.getPendingActions)
      .toHaveBeenCalledTimes(2);

    expect(text()).toContain(
      'Loading pending actions...',
    );

    request.next(pending());
    request.complete();

    expect(component.pendingLoading()).toBe(false);
  });

  it('clears both datasets on logout', () => {
    profile.set(null);
    render();

    expect(component.data()).toBeNull();

    expect(component.pendingData()).toBeNull();

    expect(component.metrics()).toEqual([]);

    expect(component.pendingActions()).toEqual([]);

    expect(component.totalPendingActions()).toBeNull();

    expect(text()).not.toContain(user.fullName);
  });

  it.each([
    { isActive: false },
    { emailConfirmed: false },
  ])('blocks ineligible profiles %o', changes => {
    profile.set({ ...user, ...changes });

    render();

    component.refreshAll();

    expect(component.data()).toBeNull();

    expect(component.pendingData()).toBeNull();

    expect(api.getDashboard).toHaveBeenCalledTimes(1);

    expect(api.getPendingActions)
      .toHaveBeenCalledTimes(1);

    expect(text()).toContain(
      'Dashboard access is unavailable.',
    );
  });

  it('blocks an unknown role', () => {
    profile.set({
      ...user,
      role: 'Unknown' as AppRole,
    });

    render();

    expect(component.data()).toBeNull();

    expect(component.pendingData()).toBeNull();

    expect(api.getDashboard).toHaveBeenCalledTimes(1);

    expect(api.getPendingActions)
      .toHaveBeenCalledTimes(1);
  });

  it('ignores previous account responses after logout', () => {
    const oldDashboard =
      new Subject<DashboardResponse>();

    const oldPending =
      new Subject<PendingActionsResponse>();

    api.getDashboard.mockReturnValue(oldDashboard);

    api.getPendingActions.mockReturnValue(oldPending);

    component.refreshAll();

    profile.set(null);
    render();

    oldDashboard.next(dashboard());
    oldPending.next(pending());

    oldDashboard.complete();
    oldPending.complete();

    render();

    expect(component.data()).toBeNull();

    expect(component.pendingData()).toBeNull();

    expect(component.metrics()).toEqual([]);

    expect(component.pendingActions()).toEqual([]);
  });

  it('isolates data when switching accounts and roles', () => {
    const oldDashboard =
      new Subject<DashboardResponse>();

    const oldPending =
      new Subject<PendingActionsResponse>();

    api.getDashboard.mockReturnValue(oldDashboard);

    api.getPendingActions.mockReturnValue(oldPending);

    component.refreshAll();

    api.getDashboard.mockReturnValue(
      of(dashboard('Candidate')),
    );

    api.getPendingActions.mockReturnValue(
      of(pending('Candidate')),
    );

    profile.set({
      ...user,
      userId: '22222222-2222-4222-8222-222222222222',
      fullName: 'Candidate User',
      role: 'Candidate',
    });

    render();

    oldDashboard.next(dashboard('CEO'));
    oldPending.next(pending('CEO'));

    oldDashboard.complete();
    oldPending.complete();

    render();

    expect(component.data()?.role).toBe('Candidate');

    expect(component.pendingData()?.role)
      .toBe('Candidate');

    expect(
      component.metrics().map(item => item.key),
    ).toEqual(
      ROLE_METRICS.Candidate.map(item => item.key),
    );

    expect(text()).toContain('Candidate User');

    expect(text()).not.toContain('Test User');
  });

  it('reloads data when switching to another same-role account', () => {
    const previous =
      new Subject<DashboardResponse>();

    api.getDashboard.mockReturnValue(previous);

    component.load();

    const replacement = dashboard('CEO', {
      metrics: [{
        ...dashboard().metrics[0],
        value: 8,
      }],
    });

    api.getDashboard.mockReturnValue(of(replacement));

    profile.set({
      ...user,
      userId: '33333333-3333-4333-8333-333333333333',
      fullName: 'Another CEO',
    });

    render();

    previous.next(dashboard());
    previous.complete();

    expect(component.metrics()[0].value).toBe(8);
  });

  it('unsubscribes outstanding requests on destruction', () => {
    const dashboardRequest =
      new Subject<DashboardResponse>();

    const pendingRequest =
      new Subject<PendingActionsResponse>();

    api.getDashboard.mockReturnValue(dashboardRequest);

    api.getPendingActions.mockReturnValue(pendingRequest);

    component.refreshAll();

    expect(dashboardRequest.observed).toBe(true);

    expect(pendingRequest.observed).toBe(true);

    fixture.destroy();

    expect(dashboardRequest.observed).toBe(false);

    expect(pendingRequest.observed).toBe(false);
  });
});
