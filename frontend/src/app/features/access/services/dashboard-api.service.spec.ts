import {
  provideHttpClient,
} from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { TestBed } from '@angular/core/testing';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { DashboardApiService } from './dashboard-api.service';

import type {
  DashboardResponse,
  PendingActionsResponse,
} from '../models/dashboard.models';

describe('DashboardApiService', () => {
  let service: DashboardApiService;
  let http: HttpTestingController;

  const dashboardUrl = '/api/v1/dashboard';
  const pendingUrl = `${dashboardUrl}/pending-actions`;

  const generatedAtUtc = '2026-12-02T10:00:00Z';

  function dashboard(
    overrides: Partial<DashboardResponse> = {},
  ): DashboardResponse {
    return {
      role: 'CEO',
      generatedAtUtc,
      isPartial: false,
      metrics: [],
      pendingIntegrations: [],
      ...overrides,
    };
  }

  function pending(
    overrides: Partial<PendingActionsResponse> = {},
  ): PendingActionsResponse {
    return {
      role: 'CEO',
      generatedAtUtc,
      isPartial: false,
      totalPendingActions: 0,
      actions: [],
      pendingIntegrations: [],
      ...overrides,
    };
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(DashboardApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('creates the dashboard API service', () => {
    expect(service).toBeTruthy();
  });

  it('uses the exact dashboard GET endpoint', () => {
    const response = dashboard();

    service.getDashboard().subscribe(result => {
      expect(result).toEqual(response);
    });

    const request = http.expectOne(dashboardUrl);

    expect(request.request.method).toBe('GET');
    expect(request.request.body).toBeNull();
    expect(request.request.params.keys()).toEqual([]);

    request.flush(response);
  });

  it('uses the exact pending actions GET endpoint', () => {
    const response = pending();

    service.getPendingActions().subscribe(result => {
      expect(result).toEqual(response);
    });

    const request = http.expectOne(pendingUrl);

    expect(request.request.method).toBe('GET');
    expect(request.request.body).toBeNull();
    expect(request.request.params.keys()).toEqual([]);

    request.flush(response);
  });

  for (const role of [
    'CEO',
    'HRManager',
    'Employee',
    'Candidate',
  ]) {
    it(`preserves the ${role} dashboard response`, () => {
      const response = dashboard({ role });

      service.getDashboard().subscribe(result => {
        expect(result.role).toBe(role);
        expect(result).toEqual(response);
      });

      http.expectOne(dashboardUrl).flush(response);
    });
  }

  it('preserves an available zero metric', () => {
    const response = dashboard({
      metrics: [{
        key: 'test_metric',
        label: 'Test metric',
        value: 0,
        status: 'available',
      }],
    });

    service.getDashboard().subscribe(result => {
      expect(result.metrics[0].value).toBe(0);
      expect(result.metrics[0].status).toBe('available');
    });

    http.expectOne(dashboardUrl).flush(response);
  });

  it('preserves an unavailable nullable metric', () => {
    const response = dashboard({
      isPartial: true,
      metrics: [{
        key: 'test_integration',
        label: 'Test integration',
        value: null,
        status: 'unavailable',
      }],
    });

    service.getDashboard().subscribe(result => {
      expect(result.metrics[0].value).toBeNull();
      expect(result.metrics[0].status).toBe('unavailable');
    });

    http.expectOne(dashboardUrl).flush(response);
  });

  it('preserves stale cached metric values', () => {
    const response = dashboard({
      isPartial: true,
      metrics: [{
        key: 'test_integration',
        label: 'Test integration',
        value: 12,
        status: 'stale',
      }],
    });

    service.getDashboard().subscribe(result => {
      expect(result.metrics[0].value).toBe(12);
      expect(result.metrics[0].status).toBe('stale');
    });

    http.expectOne(dashboardUrl).flush(response);
  });

  it('preserves partial dashboard integration metadata', () => {
    const response = dashboard({
      isPartial: true,
      pendingIntegrations: ['Jira'],
    });

    service.getDashboard().subscribe(result => {
      expect(result.isPartial).toBe(true);
      expect(result.pendingIntegrations).toEqual(['Jira']);
      expect(result.generatedAtUtc).toBe(generatedAtUtc);
    });

    http.expectOne(dashboardUrl).flush(response);
  });

  it('preserves an empty dashboard response', () => {
    service.getDashboard().subscribe(result => {
      expect(result.metrics).toEqual([]);
      expect(result.pendingIntegrations).toEqual([]);
    });

    http.expectOne(dashboardUrl).flush(dashboard());
  });

  it('preserves a zero pending action total', () => {
    service.getPendingActions().subscribe(result => {
      expect(result.totalPendingActions).toBe(0);
      expect(result.actions).toEqual([]);
    });

    http.expectOne(pendingUrl).flush(pending());
  });

  it('preserves a nullable pending action total', () => {
    const response = pending({
      isPartial: true,
      totalPendingActions: null,
    });

    service.getPendingActions().subscribe(result => {
      expect(result.totalPendingActions).toBeNull();
      expect(result.isPartial).toBe(true);
    });

    http.expectOne(pendingUrl).flush(response);
  });

  it('preserves action counts and nullable deep links', () => {
    const response = pending({
      totalPendingActions: 3,
      actions: [{
        key: 'test_action',
        label: 'Test action',
        count: 3,
        deepLink: null,
        status: 'available',
      }],
    });

    service.getPendingActions().subscribe(result => {
      expect(result.actions[0].count).toBe(3);
      expect(result.actions[0].deepLink).toBeNull();
      expect(result.totalPendingActions).toBe(3);
    });

    http.expectOne(pendingUrl).flush(response);
  });

  it('preserves unavailable pending action data', () => {
    const response = pending({
      isPartial: true,
      totalPendingActions: null,
      pendingIntegrations: ['Test integration'],
      actions: [{
        key: 'test_action',
        label: 'Test action',
        count: null,
        deepLink: null,
        status: 'unavailable',
      }],
    });

    service.getPendingActions().subscribe(result => {
      expect(result.actions[0].count).toBeNull();
      expect(result.actions[0].status).toBe('unavailable');
      expect(result.pendingIntegrations)
        .toEqual(['Test integration']);
    });

    http.expectOne(pendingUrl).flush(response);
  });

  it('propagates dashboard unauthorized responses', () => {
    service.getDashboard().subscribe({
      next: () => {
        throw new Error('Unexpected successful response');
      },
      error: error => {
        expect(error.status).toBe(401);
      },
    });

    http.expectOne(dashboardUrl).flush(null, {
      status: 401,
      statusText: 'Unauthorized',
    });
  });

  it('propagates pending actions forbidden responses', () => {
    service.getPendingActions().subscribe({
      next: () => {
        throw new Error('Unexpected successful response');
      },
      error: error => {
        expect(error.status).toBe(403);
      },
    });

    http.expectOne(pendingUrl).flush(null, {
      status: 403,
      statusText: 'Forbidden',
    });
  });

  it('propagates server errors without fake dashboard data', () => {
    service.getDashboard().subscribe({
      next: () => {
        throw new Error('Unexpected successful response');
      },
      error: error => {
        expect(error.status).toBe(500);
      },
    });

    http.expectOne(dashboardUrl).flush(null, {
      status: 500,
      statusText: 'Internal Server Error',
    });
  });

  it('does not supply client-controlled actor or role', () => {
    service.getDashboard().subscribe();
    service.getPendingActions().subscribe();

    const requests = [
      http.expectOne(dashboardUrl),
      http.expectOne(pendingUrl),
    ];

    for (const request of requests) {
      expect(request.request.params.keys()).toEqual([]);
      expect(request.request.body).toBeNull();
      expect(request.request.headers.has('X-User-Id'))
        .toBe(false);
      expect(request.request.headers.has('X-Role'))
        .toBe(false);
    }

    requests[0].flush(dashboard());
    requests[1].flush(pending());
  });
});
