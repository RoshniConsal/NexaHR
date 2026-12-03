import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import {
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';

import {
  AttendanceCorrectionApiService,
} from './attendance-correction-api.service';

import type {
  CreateCorrectionRequest,
} from './attendance-correction.models';

describe('AttendanceCorrectionApiService', () => {
  let service: AttendanceCorrectionApiService;
  let http: HttpTestingController;

  const url = '/api/v1/attendance-corrections';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(
      AttendanceCorrectionApiService,
    );

    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads own correction history', () => {
    service.getCorrections({
      scope: 'Own',
      page: 1,
      pageSize: 20,
    }).subscribe();

    const req = http.expectOne(
      r => r.url === url,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('scope')).toBe('Own');

    req.flush({});
  });

  it('preserves inbox filters', () => {
    service.getCorrections({
      scope: 'Inbox',
      status: 'Pending',
      fromDate: '2026-12-01',
      toDate: '2026-12-03',
      page: 2,
      pageSize: 20,
    }).subscribe();

    const req = http.expectOne(
      r => r.url === url,
    );

    expect(req.request.params.get('scope')).toBe('Inbox');
    expect(req.request.params.get('status')).toBe('Pending');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('fromDate'))
      .toBe('2026-12-01');

    req.flush({});
  });

  it('submits a correction without an invented employee ID', () => {
    const request: CreateCorrectionRequest = {
      businessDate: '2026-12-02',
      attendanceId: null,
      originalAttendanceRowVersion: null,
      proposedClockInAt: '2026-12-02T03:30:00Z',
      proposedClockOutAt: null,
      location: 'Office',
      reason: 'Missed clock-in.',
    };

    service.createCorrection(request).subscribe();

    const req = http.expectOne(url);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    expect(req.request.body.employeeId).toBeUndefined();

    req.flush({}, {
      status: 201,
      statusText: 'Created',
    });
  });

  it('loads exact correction details', () => {
    service.getCorrection('correction-1').subscribe();

    const req = http.expectOne(
      `${url}/correction-1`,
    );

    expect(req.request.method).toBe('GET');

    req.flush({});
  });

  it('preserves decision version and idempotency key', () => {
    const request = {
      decision: 'Approved' as const,
      comment: null,
      rowVersion: 'AAAAAAAAAAE=',
      idempotencyKey: 'decision-test-1',
    };

    service.decideCorrection(
      'correction-1',
      request,
    ).subscribe();

    const req = http.expectOne(
      `${url}/correction-1/decisions`,
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);

    req.flush({});
  });

  it('preserves server conflict errors', () => {
    let status = 0;

    service.decideCorrection('correction-1', {
      decision: 'Approved',
      comment: null,
      rowVersion: 'AAAAAAAAAAE=',
    }).subscribe({
      error: error => {
        status = error.status;
      },
    });

    const req = http.expectOne(
      `${url}/correction-1/decisions`,
    );

    req.flush({
      errorCode: 'CONFLICT',
      message: 'Refresh the correction.',
    }, {
      status: 409,
      statusText: 'Conflict',
    });

    expect(status).toBe(409);
  });
});
