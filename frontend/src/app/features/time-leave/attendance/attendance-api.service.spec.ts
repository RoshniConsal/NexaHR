import { TestBed } from '@angular/core/testing';

import {
  provideHttpClient,
} from '@angular/common/http';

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

import {
  AttendanceApiService,
} from './attendance-api.service';

describe('AttendanceApiService', () => {
  let service: AttendanceApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(AttendanceApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('sends clock-in without a client timestamp', () => {
    service.clockIn({ location: 'Office' }).subscribe();

    const req = http.expectOne(
      '/api/v1/attendance/clock-in',
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      location: 'Office',
    });

    req.flush({});
  });

  it('preserves the clock-out concurrency token', () => {
    const body = {
      attendanceId: 'attendance-1',
      rowVersion: 'AAAAAAAAAAE=',
    };

    service.clockOut(body).subscribe();

    const req = http.expectOne(
      '/api/v1/attendance/clock-out',
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);

    req.flush({});
  });

  it('sends explicit employee scope and false filters', () => {
    service.getAttendance({
      employeeId: 'employee-1',
      isOpen: false,
      page: 2,
      pageSize: 20,
    }).subscribe();

    const req = http.expectOne(
      request => request.url === '/api/v1/attendance',
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('employeeId'))
      .toBe('employee-1');
    expect(req.request.params.get('isOpen'))
      .toBe('false');
    expect(req.request.params.get('page'))
      .toBe('2');
    expect(req.request.params.get('pageSize'))
      .toBe('20');

    req.flush({
      page: 2,
      pageSize: 20,
      totalCount: 0,
      items: [],
    });
  });

  it('omits undefined filters', () => {
    service.getAttendance({
      employeeId: undefined,
    }).subscribe();

    const req = http.expectOne('/api/v1/attendance');

    expect(req.request.params.keys()).toEqual([]);

    req.flush({
      page: 1,
      pageSize: 50,
      totalCount: 0,
      items: [],
    });
  });

  it('requests an exact attendance record', () => {
    service.getAttendanceById('attendance-1')
      .subscribe();

    const req = http.expectOne(
      '/api/v1/attendance/attendance-1',
    );

    expect(req.request.method).toBe('GET');

    req.flush({});
  });

  it('requests employee directory pagination', () => {
    service.getEmployeeDirectory(3).subscribe();

    const req = http.expectOne(
      request => request.url === '/api/v1/employees',
    );

    expect(req.request.params.get('page')).toBe('3');
    expect(req.request.params.get('pageSize'))
      .toBe('100');

    req.flush({
      success: true,
      code: 'Success',
      message: 'Success.',
      data: {
        page: 3,
        pageSize: 100,
        totalCount: 0,
        items: [],
      },
    });
  });

  it('preserves backend conflict responses', () => {
    let receivedStatus = 0;
    let receivedCode = '';

    service.clockOut({
      attendanceId: 'attendance-1',
      rowVersion: 'AAAAAAAAAAE=',
    }).subscribe({
      error: error => {
        receivedStatus = error.status;
        receivedCode = error.error.errorCode;
      },
    });

    const req = http.expectOne(
      '/api/v1/attendance/clock-out',
    );

    req.flush(
      {
        errorCode: 'TEST_CONFLICT',
        message: 'Conflict',
      },
      {
        status: 409,
        statusText: 'Conflict',
      },
    );

    expect(receivedStatus).toBe(409);
    expect(receivedCode).toBe('TEST_CONFLICT');
  });
});
