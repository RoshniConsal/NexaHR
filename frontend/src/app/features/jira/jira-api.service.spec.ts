import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { JiraApiService } from './jira-api.service';

describe('JiraApiService', () => {
  let service: JiraApiService;
  let http: HttpTestingController;

  const base = '/api/v1/integrations/jira';
  const employeeId = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(JiraApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('API-136 reads connection status', () => {
    service.getConnection().subscribe();

    const req = http.expectOne(`${base}/connection`);
    expect(req.request.method).toBe('GET');
    req.flush({ isConfigured: false, canManage: false });
  });

  it('API-137 updates connection without credentials', () => {
    const body = {
      siteUrl: 'https://example.atlassian.net',
      projectKey: 'HR',
      expectedConfigurationVersion: 0,
    };

    service.updateConnection(body).subscribe();

    const req = http.expectOne(`${base}/connection`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(body);
    req.flush({ configurationVersion: 1 });
  });

  it('API-138 searches accounts with query and offset', () => {
    service.searchAccounts({
      query: 'Alex', startAt: 20,
    }).subscribe();

    const req = http.expectOne(r =>
      r.url === `${base}/accounts`,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('query')).toBe('Alex');
    expect(req.request.params.get('startAt')).toBe('20');
    expect(req.request.params.has('accountId')).toBe(false);

    req.flush({ accounts: [], startAt: 20, hasMore: false });
  });

  it('API-138 supports exact account ID lookup', () => {
    service.searchAccounts({
      accountId: 'abc:123',
    }).subscribe();

    const req = http.expectOne(r =>
      r.url === `${base}/accounts`,
    );

    expect(req.request.params.get('accountId')).toBe('abc:123');
    expect(req.request.params.get('startAt')).toBe('0');
    expect(req.request.params.has('query')).toBe(false);

    req.flush({ accounts: [], startAt: 0, hasMore: false });
  });

  it('API-139 retrieves paginated employee mappings', () => {
    service.getMappings({
      employeeId, page: 2, pageSize: 20,
    }).subscribe();

    const req = http.expectOne(r =>
      r.url === `${base}/mappings`,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('employeeId')).toBe(employeeId);
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('20');

    req.flush({ mappings: [], page: 2, pageSize: 20, totalCount: 0 });
  });

  it('API-140 sends mapping versions and verification', () => {
    const body = {
      jiraAccountId: 'abc:123',
      verificationMethod: 'AuthorizedLookup' as const,
      expectedConfigurationVersion: 1,
      expectedMappingVersion: 0,
      externalVerificationConfirmed: false,
    };

    service.updateMapping(employeeId, body).subscribe();

    const req = http.expectOne(`${base}/mappings/${employeeId}`);

    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(body);

    req.flush({ employeeId, mappingVersion: 1 });
  });

  it('API-141 removes mapping using query versions', () => {
    service.removeMapping(employeeId, 2, 3).subscribe();

    const req = http.expectOne(r =>
      r.url === `${base}/mappings/${employeeId}`,
    );

    expect(req.request.method).toBe('DELETE');
    expect(req.request.params.get('expectedConfigurationVersion')).toBe('2');
    expect(req.request.params.get('expectedMappingVersion')).toBe('3');
    expect(req.request.body).toBeNull();

    req.flush({ employeeId, isActive: false });
  });

  it('API-142 preserves pending synchronization status', () => {
    const body = {
      scope: 'Project' as const,
      expectedConfigurationVersion: 1,
    };

    let status = '';

    service.createSyncRun(body).subscribe(
      result => status = result.status,
    );

    const req = http.expectOne(`${base}/sync-runs`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);

    req.flush(
      { status: 'Pending' },
      { status: 202, statusText: 'Accepted' },
    );

    expect(status).toBe('Pending');
  });

  it('API-143 retrieves tasks without employee override', () => {
    service.getTasks({ page: 2, pageSize: 20 }).subscribe();

    const req = http.expectOne(r =>
      r.url === `${base}/tasks`,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('20');
    expect(req.request.params.has('employeeId')).toBe(false);
    expect(req.request.params.has('runId')).toBe(false);

    req.flush({ tasks: [], page: 2, pageSize: 20 });
  });

  it('API-143 reads requested sync run', () => {
    service.getTasks({ runId: employeeId }).subscribe();

    const req = http.expectOne(r =>
      r.url === `${base}/tasks`,
    );

    expect(req.request.params.get('runId')).toBe(employeeId);

    req.flush({ tasks: [], requestedSyncRun: null });
  });

  it('preserves server version conflict errors', () => {
    let status = 0;

    service.removeMapping(employeeId, 1, 1).subscribe({
      error: error => status = error.status,
    });

    const req = http.expectOne(r =>
      r.url === `${base}/mappings/${employeeId}`,
    );

    req.flush(
      { errorCode: 'CONFLICT', message: 'Version changed' },
      { status: 409, statusText: 'Conflict' },
    );

    expect(status).toBe(409);
  });
});
