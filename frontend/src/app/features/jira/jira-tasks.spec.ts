import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import {
  afterEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AuthService } from '../../core/auth/auth.service';
import { JiraApiService } from './jira-api.service';
import { JiraTasksPage } from './jira-tasks';

import type {
  JiraConnection,
  JiraSyncRun,
  JiraTasksResponse,
} from './jira.models';

describe('JiraTasksPage first synchronization', () => {
  const actorId =
    '11111111-1111-4111-8111-111111111111';

  const runId =
    '22222222-2222-4222-8222-222222222222';

  function response(
    overrides: Partial<JiraTasksResponse> = {},
  ): JiraTasksResponse {
    return {
      tasks: [],
      page: 1,
      pageSize: 20,
      totalCount: 0,
      connectionStatus: 'Configured',
      isMappingRequired: false,
      isStale: true,
      lastSuccessfulSyncAtUtc: null,
      latestSyncRun: null,
      requestedSyncRun: null,
      configurationVersion: 4,
      mappingVersion: 7,
      ...overrides,
    };
  }

  function run(
    overrides: Partial<JiraSyncRun> = {},
  ): JiraSyncRun {
    return {
      runId,
      scope: 'Employee',
      status: 'Succeeded',
      configurationVersion: 4,
      mappingVersion: 7,
      requestedAtUtc: '2026-12-03T10:00:00Z',
      startedAtUtc: null,
      completedAtUtc: null,
      pagesFetched: 0,
      issuesFetched: 0,
      errorCode: null,
      ...overrides,
    };
  }

  function connection(
    canManage: boolean,
  ): JiraConnection {
    return {
      connectionId: actorId,
      isConfigured: true,
      siteUrl: 'https://example.atlassian.net',
      projectId: '10001',
      projectKey: 'HR',
      configurationVersion: 4,
      connectionStatus: 'Configured',
      lastSyncStatus: null,
      lastSuccessfulSyncAtUtc: null,
      lastSyncCompletedAtUtc: null,
      lastSyncErrorCode: null,
      isStale: true,
      canManage,
    };
  }

  async function setup(
    role = 'Employee',
    data = response(),
    canManage = true,
  ) {
    const profile = signal({
      userId: actorId,
      role,
      isActive: true,
      emailConfirmed: true,
    });

    const api = {
      getTasks: vi.fn().mockReturnValue(of(data)),
      getConnection: vi.fn().mockReturnValue(
        of(connection(canManage)),
      ),
      createSyncRun: vi.fn(),
    };

    TestBed.configureTestingModule({
      imports: [JiraTasksPage],
      providers: [
        {
          provide: AuthService,
          useValue: { profile },
        },
        {
          provide: JiraApiService,
          useValue: api,
        },
      ],
    });

    const fixture =
      TestBed.createComponent(JiraTasksPage);

    await fixture.whenStable();

    const page = fixture.componentInstance;

    await vi.waitFor(() => {
      expect(page.busy()).toBe(false);
    });

    fixture.detectChanges();

    return { page, api, profile, fixture };
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('allows the first Employee synchronization', async () => {
    const { page, api } = await setup();

    expect(page.response()?.latestSyncRun).toBeNull();

    expect(page.syncRequest()).toEqual({
      scope: 'Employee',
      expectedConfigurationVersion: 4,
      expectedMappingVersion: 7,
    });

    expect(api.getConnection).not.toHaveBeenCalled();

    page.confirmed.set(true);
    expect(page.canSync()).toBe(true);
  });

  it('uses current versions instead of old run versions', async () => {
    const { page } = await setup(
      'Employee',
      response({
        configurationVersion: 8,
        mappingVersion: 12,
        latestSyncRun: run({
          configurationVersion: 2,
          mappingVersion: 3,
        }),
      }),
    );

    expect(page.syncRequest()).toEqual({
      scope: 'Employee',
      expectedConfigurationVersion: 8,
      expectedMappingVersion: 12,
    });
  });

  it.each([
    null,
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
  ])('blocks invalid configuration version %s', async value => {
    const { page } = await setup(
      'Employee',
      response({ configurationVersion: value }),
    );

    expect(page.syncRequest()).toBeNull();
  });

  it.each([
    null,
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
  ])('blocks invalid mapping version %s', async value => {
    const { page } = await setup(
      'Employee',
      response({ mappingVersion: value }),
    );

    expect(page.syncRequest()).toBeNull();
  });

  it('does not fall back to historical versions', async () => {
    const { page } = await setup(
      'Employee',
      response({
        configurationVersion: null,
        mappingVersion: null,
        latestSyncRun: run(),
      }),
    );

    expect(page.syncRequest()).toBeNull();
  });

  it('blocks synchronization when mapping is required', async () => {
    const { page } = await setup(
      'Employee',
      response({ isMappingRequired: true }),
    );

    expect(page.syncRequest()).toBeNull();
  });

  it.each([
    'NotConfigured',
    'CredentialsUnavailable',
    'ConfigurationMismatch',
  ])('blocks connection status %s', async status => {
    const { page } = await setup(
      'Employee',
      response({ connectionStatus: status }),
    );

    expect(page.syncRequest()).toBeNull();
  });

  it('requires explicit confirmation before POST', async () => {
    const { page, api } = await setup();

    expect(page.canSync()).toBe(false);

    await page.synchronize();

    expect(api.createSyncRun).not.toHaveBeenCalled();
  });

  it.each(['Pending', 'Running'])(
    'blocks duplicate synchronization while %s',
    async status => {
      const { page, api } = await setup(
        'Employee',
        response({
          latestSyncRun: run({ status }),
        }),
      );

      page.confirmed.set(true);

      expect(page.canSync()).toBe(false);

      await page.synchronize();

      expect(api.createSyncRun).not.toHaveBeenCalled();
    },
  );

  it('preserves authorized HR project synchronization', async () => {
    const { page, api } = await setup(
      'HRManager',
      response({ mappingVersion: null }),
    );

    expect(api.getConnection).toHaveBeenCalledOnce();

    expect(page.syncRequest()).toEqual({
      scope: 'Project',
      expectedConfigurationVersion: 4,
    });

    page.confirmed.set(true);
    expect(page.canSync()).toBe(true);
  });

  it('blocks HR without management permission', async () => {
    const { page } = await setup(
      'HRManager',
      response({ mappingVersion: null }),
      false,
    );

    expect(page.syncRequest()).toBeNull();
  });

  it.each(['CEO', 'Candidate'])(
    'denies unauthorized role %s',
    async role => {
      const { page, api } = await setup(role);

      expect(page.authorized()).toBe(false);
      expect(page.syncRequest()).toBeNull();

      expect(api.getTasks).not.toHaveBeenCalled();
      expect(api.getConnection).not.toHaveBeenCalled();
    },
  );

  it('blocks synchronization after actor changes', async () => {
    const { page, profile, api } = await setup();

    page.confirmed.set(true);

    profile.update(value => ({
      ...value,
      userId: runId,
    }));

    expect(page.authorized()).toBe(false);
    expect(page.canSync()).toBe(false);

    await page.synchronize();

    expect(api.createSyncRun).not.toHaveBeenCalled();
  });

  it('submits first-sync POST with exact current versions', async () => {
    const { page, api } = await setup();

    const accepted = run({ status: 'Pending' });

    api.createSyncRun.mockReturnValue(of(accepted));

    api.getTasks.mockReturnValue(
      of(response({
        latestSyncRun: accepted,
        requestedSyncRun: accepted,
      })),
    );

    page.confirmed.set(true);

    await page.synchronize();

    expect(api.createSyncRun).toHaveBeenCalledOnce();

    expect(api.createSyncRun).toHaveBeenCalledWith({
      scope: 'Employee',
      expectedConfigurationVersion: 4,
      expectedMappingVersion: 7,
    });

    expect(api.getTasks).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      runId,
    });

    expect(page.activeRun()?.status).toBe('Pending');
    expect(page.confirmed()).toBe(false);
    expect(page.canSync()).toBe(false);
    expect(page.error()).toBe('');
  });
});
