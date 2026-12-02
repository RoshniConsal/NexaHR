import {
  provideHttpClient,
} from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';

import type {
  UserProfile,
} from '../../../core/auth/auth.models';

import type {
  AuditEventResponse,
  AuditEventListResponse,
} from '../models/audit.models';

import { AuditApiService } from './audit-api.service';

describe('AuditApiService', () => {
  const baseUrl = '/api/v1/audit-events';

  const eventId =
    '11111111-1111-4111-8111-111111111111';

  const actorId =
    '22222222-2222-4222-8222-222222222222';

  const entityId =
    '33333333-3333-4333-8333-333333333333';

  const user: UserProfile = {
    userId: actorId,
    fullName: 'Test HR Manager',
    email: 'hr@example.test',
    phoneNumber: null,
    role: 'HRManager',
    emailConfirmed: true,
    isActive: true,
  };

  const event: AuditEventResponse = {
    eventId,
    actorUserId: actorId,
    actorRole: 'HRManager',
    module: 'Departments',
    action: 'DepartmentCreated',
    entityType: 'Department',
    entityId,
    outcome: 'success',
    reasonCode: null,
    correlationId: null,
    createdAtUtc: '2026-12-02T10:00:00Z',
    isRedacted: true,
  };

  const list: AuditEventListResponse = {
    items: [event],
    page: 1,
    pageSize: 20,
    totalCount: 1,
  };

  let service: AuditApiService;
  let http: HttpTestingController;

  let profile: ReturnType<
    typeof signal<UserProfile | null>
  >;

  beforeEach(() => {
    profile = signal<UserProfile | null>(user);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { profile },
        },
      ],
    });

    service = TestBed.inject(AuditApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  function expectListRequest() {
    return http.expectOne(request =>
      request.url === baseUrl &&
      request.params.get('Format') === 'json',
    );
  }

  function expectExportRequest() {
    return http.expectOne(request =>
      request.url === baseUrl &&
      request.params.get('Format') === 'csv',
    );
  }

  it('creates the audit API service', () => {
    expect(service).toBeTruthy();
  });

  it('loads the audit list using GET and JSON format', () => {
    const next = vi.fn();

    service.getAuditEvents().subscribe(next);

    const request = expectListRequest();

    expect(request.request.method).toBe('GET');
    expect(request.request.body).toBeNull();
    expect(request.request.responseType).toBe('json');

    expect(request.request.params.keys())
      .toEqual(['Format']);

    request.flush(list);

    expect(next).toHaveBeenCalledWith(list);
  });

  it('sends all supported HR Manager filters', () => {
    service.getAuditEvents({
      module: 'Departments',
      action: 'DepartmentCreated',
      outcome: 'success',
      actorUserId: actorId,
      entityId,
      fromUtc: '2026-12-01T00:00:00Z',
      toUtc: '2026-12-02T23:59:59Z',
      page: 2,
      pageSize: 50,
    }).subscribe();

    const request = expectListRequest();
    const params = request.request.params;

    expect(params.get('Module')).toBe('Departments');

    expect(params.get('Action'))
      .toBe('DepartmentCreated');

    expect(params.get('Outcome')).toBe('success');

    expect(params.get('ActorUserId')).toBe(actorId);
    expect(params.get('EntityId')).toBe(entityId);

    expect(params.get('FromUtc'))
      .toBe('2026-12-01T00:00:00Z');

    expect(params.get('ToUtc'))
      .toBe('2026-12-02T23:59:59Z');

    expect(params.get('Page')).toBe('2');
    expect(params.get('PageSize')).toBe('50');

    expect(params.keys()).toHaveLength(10);

    request.flush({
      ...list,
      page: 2,
      pageSize: 50,
    });
  });

  it('trims filter values', () => {
    service.getAuditEvents({
      module: ' Departments ',
      action: ' DepartmentCreated ',
      outcome: ' success ',
      actorUserId: ` ${actorId} `,
    }).subscribe();

    const request = expectListRequest();
    const params = request.request.params;

    expect(params.get('Module')).toBe('Departments');

    expect(params.get('Action'))
      .toBe('DepartmentCreated');

    expect(params.get('Outcome')).toBe('success');
    expect(params.get('ActorUserId')).toBe(actorId);

    request.flush(list);
  });

  it('omits empty and whitespace-only filters', () => {
    service.getAuditEvents({
      module: '',
      action: '   ',
      outcome: '',
      actorUserId: ' ',
      entityId: '',
      fromUtc: ' ',
      toUtc: '',
    }).subscribe();

    const request = expectListRequest();

    expect(request.request.params.keys())
      .toEqual(['Format']);

    request.flush(list);
  });

  it('does not forward unapproved query properties', () => {
    const query = {
      module: 'Departments',
      role: 'CEO',
      userId: actorId,
      format: 'csv',
      includeSensitiveData: true,
    };

    service.getAuditEvents(query).subscribe();

    const request = expectListRequest();

    expect(request.request.params.keys().sort())
      .toEqual(['Format', 'Module']);

    request.flush(list);
  });

  it('supports the minimum pagination values', () => {
    service.getAuditEvents({
      page: 1,
      pageSize: 1,
    }).subscribe();

    const request = expectListRequest();

    expect(request.request.params.get('Page'))
      .toBe('1');

    expect(request.request.params.get('PageSize'))
      .toBe('1');

    request.flush(list);
  });

  it('supports the maximum pagination values', () => {
    service.getAuditEvents({
      page: 100000,
      pageSize: 100,
    }).subscribe();

    const request = expectListRequest();

    expect(request.request.params.get('Page'))
      .toBe('100000');

    expect(request.request.params.get('PageSize'))
      .toBe('100');

    request.flush({
      items: [],
      page: 100000,
      pageSize: 100,
      totalCount: 0,
    });
  });

  it('preserves an empty audit list', () => {
    const next = vi.fn();

    const empty = {
      ...list,
      items: [],
      totalCount: 0,
    };

    service.getAuditEvents().subscribe(next);

    expectListRequest().flush(empty);

    expect(next).toHaveBeenCalledWith(empty);
  });

  it('allows CEO audit list without identity filters', () => {
    profile.set({ ...user, role: 'CEO' });

    service.getAuditEvents({
      module: 'Company',
      outcome: 'success',
    }).subscribe();

    const request = expectListRequest();

    expect(request.request.params.has('ActorUserId'))
      .toBe(false);

    expect(request.request.params.has('EntityId'))
      .toBe(false);

    request.flush({
      ...list,
      items: [],
      totalCount: 0,
    });
  });

  it.each([
    { actorUserId: actorId },
    { entityId },
    { actorUserId: actorId, entityId },
  ])('blocks CEO identity filters: %j', filters => {
    profile.set({ ...user, role: 'CEO' });

    const error = vi.fn();

    service.getAuditEvents(filters).subscribe({
      error,
    });

    expect(error).toHaveBeenCalledTimes(1);

    http.expectNone(request =>
      request.url === baseUrl,
    );
  });

  it('omits blank CEO identity filters', () => {
    profile.set({ ...user, role: 'CEO' });

    service.getAuditEvents({
      actorUserId: ' ',
      entityId: '',
    }).subscribe();

    const request = expectListRequest();

    expect(request.request.params.keys())
      .toEqual(['Format']);

    request.flush({
      ...list,
      items: [],
      totalCount: 0,
    });
  });

  it('loads authorized event details using GET', () => {
    const next = vi.fn();

    service.getAuditEvent(eventId).subscribe(next);

    const request = http.expectOne(
      `${baseUrl}/${eventId}`,
    );

    expect(request.request.method).toBe('GET');
    expect(request.request.body).toBeNull();

    expect(request.request.params.keys())
      .toHaveLength(0);

    request.flush(event);

    expect(next).toHaveBeenCalledWith(event);
  });

  it('preserves CEO redacted event details', () => {
    profile.set({ ...user, role: 'CEO' });

    const redacted: AuditEventResponse = {
      ...event,
      actorUserId: null,
      entityId: null,
      correlationId: null,
      reasonCode: null,
      isRedacted: true,
    };

    const next = vi.fn();

    service.getAuditEvent(eventId).subscribe(next);

    http.expectOne(
      `${baseUrl}/${eventId}`,
    ).flush(redacted);

    expect(next).toHaveBeenCalledWith(redacted);
  });

  it.each([
    '',
    'not-a-guid',
    '../accounts',
    `${eventId}/other`,
    `${eventId}?format=csv`,
    ` ${eventId} `,
  ])('rejects invalid event identifier: %s', id => {
    const error = vi.fn();

    service.getAuditEvent(id).subscribe({ error });

    expect(error).toHaveBeenCalledTimes(1);

    http.expectNone(request =>
      request.url.startsWith(baseUrl),
    );
  });

  it('exports CSV as a Blob for HR Manager', () => {
    const next = vi.fn();

    service.exportAuditEvents().subscribe(next);

    const request = expectExportRequest();

    expect(request.request.method).toBe('GET');
    expect(request.request.body).toBeNull();
    expect(request.request.responseType).toBe('blob');

    expect(request.request.params.keys())
      .toEqual(['Format']);

    const csv = new Blob(
      ['EventId,Module\n'],
      { type: 'text/csv' },
    );

    request.flush(csv);

    expect(next).toHaveBeenCalledWith(csv);
  });

  it('exports using the selected audit filters', () => {
    service.exportAuditEvents({
      module: 'Departments',
      action: 'DepartmentCreated',
      outcome: 'success',
      actorUserId: actorId,
      entityId,
      fromUtc: '2026-12-01T00:00:00Z',
      toUtc: '2026-12-02T23:59:59Z',
    }).subscribe();

    const request = expectExportRequest();
    const params = request.request.params;

    expect(params.get('Module')).toBe('Departments');

    expect(params.get('Action'))
      .toBe('DepartmentCreated');

    expect(params.get('Outcome')).toBe('success');
    expect(params.get('ActorUserId')).toBe(actorId);
    expect(params.get('EntityId')).toBe(entityId);

    expect(params.get('FromUtc'))
      .toBe('2026-12-01T00:00:00Z');

    expect(params.get('ToUtc'))
      .toBe('2026-12-02T23:59:59Z');

    expect(params.keys()).toHaveLength(8);

    request.flush(new Blob([], {
      type: 'text/csv',
    }));
  });

  it('does not include pagination in CSV exports', () => {
    const filters = {
      module: 'Company',
      page: 5,
      pageSize: 20,
      format: 'json',
    };

    service.exportAuditEvents(filters).subscribe();

    const request = expectExportRequest();

    expect(request.request.params.has('Page'))
      .toBe(false);

    expect(request.request.params.has('PageSize'))
      .toBe(false);

    expect(request.request.params.get('Format'))
      .toBe('csv');

    request.flush(new Blob([], {
      type: 'text/csv',
    }));
  });

  it('blocks CEO CSV export', () => {
    profile.set({ ...user, role: 'CEO' });

    const error = vi.fn();

    service.exportAuditEvents().subscribe({
      error,
    });

    expect(error).toHaveBeenCalledTimes(1);

    http.expectNone(request =>
      request.url.startsWith(baseUrl),
    );
  });

  const deniedProfiles: Array<{
    label: string;
    value: UserProfile | null;
  }> = [
    {
      label: 'Employee',
      value: { ...user, role: 'Employee' },
    },
    {
      label: 'Candidate',
      value: { ...user, role: 'Candidate' },
    },
    {
      label: 'inactive user',
      value: { ...user, isActive: false },
    },
    {
      label: 'unverified user',
      value: { ...user, emailConfirmed: false },
    },
    {
      label: 'anonymous user',
      value: null,
    },
  ];

  for (const denied of deniedProfiles) {
    it(`blocks list access for ${denied.label}`, () => {
      profile.set(denied.value);

      const error = vi.fn();

      service.getAuditEvents().subscribe({ error });

      expect(error).toHaveBeenCalledTimes(1);

      http.expectNone(request =>
        request.url.startsWith(baseUrl),
      );
    });

    it(`blocks detail access for ${denied.label}`, () => {
      profile.set(denied.value);

      const error = vi.fn();

      service.getAuditEvent(eventId).subscribe({
        error,
      });

      expect(error).toHaveBeenCalledTimes(1);

      http.expectNone(request =>
        request.url.startsWith(baseUrl),
      );
    });

    it(`blocks CSV export for ${denied.label}`, () => {
      profile.set(denied.value);

      const error = vi.fn();

      service.exportAuditEvents().subscribe({
        error,
      });

      expect(error).toHaveBeenCalledTimes(1);

      http.expectNone(request =>
        request.url.startsWith(baseUrl),
      );
    });
  }

  it('checks list authorization at subscription time', () => {
    const operation = service.getAuditEvents();

    profile.set(null);

    const error = vi.fn();

    operation.subscribe({ error });

    expect(error).toHaveBeenCalledTimes(1);

    http.expectNone(request =>
      request.url.startsWith(baseUrl),
    );
  });

  it('checks detail authorization at subscription time', () => {
    const operation = service.getAuditEvent(eventId);

    profile.set({ ...user, role: 'Employee' });

    const error = vi.fn();

    operation.subscribe({ error });

    expect(error).toHaveBeenCalledTimes(1);

    http.expectNone(request =>
      request.url.startsWith(baseUrl),
    );
  });

  it('checks export authorization at subscription time', () => {
    const operation = service.exportAuditEvents();

    profile.set({ ...user, role: 'CEO' });

    const error = vi.fn();

    operation.subscribe({ error });

    expect(error).toHaveBeenCalledTimes(1);

    http.expectNone(request =>
      request.url.startsWith(baseUrl),
    );
  });

  it('rechecks CEO identity filter restrictions', () => {
    const operation = service.getAuditEvents({
      actorUserId: actorId,
    });

    profile.set({ ...user, role: 'CEO' });

    const error = vi.fn();

    operation.subscribe({ error });

    expect(error).toHaveBeenCalledTimes(1);

    http.expectNone(request =>
      request.url.startsWith(baseUrl),
    );
  });

  it.each([
    400, 401, 403, 429, 500,
  ])('propagates list HTTP error %s', status => {
    const error = vi.fn();

    service.getAuditEvents().subscribe({ error });

    expectListRequest().flush(
      { message: 'Request failed.' },
      {
        status,
        statusText: 'Request failed',
      },
    );

    expect(error).toHaveBeenCalledTimes(1);

    expect(error.mock.calls[0][0].status)
      .toBe(status);
  });

  it.each([
    401, 403, 404, 500,
  ])('propagates detail HTTP error %s', status => {
    const error = vi.fn();

    service.getAuditEvent(eventId).subscribe({
      error,
    });

    http.expectOne(
      `${baseUrl}/${eventId}`,
    ).flush(
      { message: 'Request failed.' },
      {
        status,
        statusText: 'Request failed',
      },
    );

    expect(error).toHaveBeenCalledTimes(1);

    expect(error.mock.calls[0][0].status)
      .toBe(status);
  });

  it.each([
    400, 401, 403, 429, 500,
  ])('propagates export HTTP error %s', status => {
    const error = vi.fn();

    service.exportAuditEvents().subscribe({
      error,
    });

    expectExportRequest().flush(
      new Blob(
        ['{"code":"export_failed"}'],
        { type: 'application/json' },
      ),
      {
        status,
        statusText: 'Export failed',
      },
    );

    expect(error).toHaveBeenCalledTimes(1);

    expect(error.mock.calls[0][0].status)
      .toBe(status);
  });

  it('propagates the backend export limit error', () => {
    const error = vi.fn();

    service.exportAuditEvents().subscribe({
      error,
    });

    const body = new Blob(
      ['{"code":"export_limit_exceeded"}'],
      { type: 'application/json' },
    );

    expectExportRequest().flush(body, {
      status: 400,
      statusText: 'Bad Request',
    });

    expect(error).toHaveBeenCalledTimes(1);

    expect(error.mock.calls[0][0].status)
      .toBe(400);

    expect(error.mock.calls[0][0].error)
      .toBe(body);
  });

  it('propagates network failures', () => {
    const error = vi.fn();

    service.getAuditEvents().subscribe({ error });

    expectListRequest().error(
      new ProgressEvent('error'),
    );

    expect(error).toHaveBeenCalledTimes(1);

    expect(error.mock.calls[0][0].status)
      .toBe(0);
  });
});
