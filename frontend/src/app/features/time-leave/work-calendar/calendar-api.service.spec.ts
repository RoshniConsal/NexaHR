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
  CalendarApiService,
} from './calendar-api.service';

import type {
  UpdateCalendarRequest,
} from './calendar.models';

describe('CalendarApiService', () => {
  let service: CalendarApiService;
  let http: HttpTestingController;

  const calendar = '/api/v1/work-calendar';
  const holidays = '/api/v1/holidays';

  const revision = {
    effectiveFrom: '2027-01-01',
    changeReason: 'Annual calendar revision',
    rowVersion: 'AAAAAAAAAAE=',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(CalendarApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads current calendar', () => {
    service.getCalendar().subscribe();

    const req = http.expectOne(calendar);

    expect(req.request.method).toBe('GET');

    req.flush({});
  });

  it('loads calendar for a selected business date', () => {
    service.getCalendar('2027-01-01').subscribe();

    const req = http.expectOne(
      r => r.url === calendar,
    );

    expect(req.request.params.get('businessDate'))
      .toBe('2027-01-01');

    req.flush({});
  });

  it('updates calendar with exact version', () => {
    const body: UpdateCalendarRequest = {
      ...revision,
      workingDays: [1, 2, 3, 4, 5],
      standardStartTime: '09:00:00',
      graceMinutes: 10,
    };

    service.updateCalendar(body).subscribe();

    const req = http.expectOne(calendar);

    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(body);

    req.flush({});
  });

  it('loads version history', () => {
    service.getVersions().subscribe();

    const req = http.expectOne(
      `${calendar}/versions`,
    );

    expect(req.request.method).toBe('GET');

    req.flush([]);
  });

  it('previews calendar impact', () => {
    const body = {
      effectiveFrom: '2027-01-01',
      graceMinutes: 15,
    };

    service.previewImpact(body).subscribe();

    const req = http.expectOne(
      `${calendar}/impact-preview`,
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);

    req.flush({});
  });

  it('loads holidays for requested year', () => {
    service.getHolidays(2027).subscribe();

    const req = http.expectOne(
      r => r.url === holidays,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('year')).toBe('2027');

    req.flush([]);
  });

  it('creates holiday with revision information', () => {
    const body = {
      ...revision,
      holidayDate: '2027-01-01',
      name: 'Test holiday',
    };

    service.createHoliday(body).subscribe();

    const req = http.expectOne(holidays);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);

    req.flush({}, {
      status: 201,
      statusText: 'Created',
    });
  });

  it('updates the exact holiday', () => {
    const body = {
      ...revision,
      name: 'Updated holiday',
    };

    service.updateHoliday('holiday-1', body)
      .subscribe();

    const req = http.expectOne(
      `${holidays}/holiday-1`,
    );

    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual(body);

    req.flush({});
  });

  it('includes required body in holiday deletion', () => {
    service.deleteHoliday('holiday-1', revision)
      .subscribe();

    const req = http.expectOne(
      `${holidays}/holiday-1`,
    );

    expect(req.request.method).toBe('DELETE');
    expect(req.request.body).toEqual(revision);

    req.flush({});
  });

  it('preserves concurrency conflict errors', () => {
    let status = 0;

    service.deleteHoliday('holiday-1', revision)
      .subscribe({
        error: error => status = error.status,
      });

    const req = http.expectOne(
      `${holidays}/holiday-1`,
    );

    req.flush({
      message: 'Calendar version changed.',
    }, {
      status: 409,
      statusText: 'Conflict',
    });

    expect(status).toBe(409);
  });
});
