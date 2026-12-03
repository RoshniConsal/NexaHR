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

import { TeamTodayApiService } from './team-today-api.service';

describe('TeamTodayApiService', () => {
  let service: TeamTodayApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(TeamTodayApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('requests the Team Today endpoint', () => {
    service.getTeamToday({
      page: 1,
      pageSize: 20,
    }).subscribe();

    const req = http.expectOne(
      r => r.url === '/api/v1/team/today',
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('20');

    req.flush({});
  });

  it('preserves server-side filters', () => {
    service.getTeamToday({
      page: 2,
      pageSize: 20,
      search: ' EMP-001 ',
      status: 'ClockedIn',
      departmentId: 'department-1',
    }).subscribe();

    const req = http.expectOne(
      r => r.url === '/api/v1/team/today',
    );

    expect(req.request.params.get('search')).toBe('EMP-001');
    expect(req.request.params.get('status')).toBe('ClockedIn');
    expect(req.request.params.get('departmentId'))
      .toBe('department-1');

    req.flush({});
  });

  it('does not invent optional filters', () => {
    service.getTeamToday({
      page: 1,
      pageSize: 20,
    }).subscribe();

    const req = http.expectOne(
      r => r.url === '/api/v1/team/today',
    );

    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.has('search')).toBe(false);
    expect(req.request.params.has('departmentId')).toBe(false);

    req.flush({});
  });
});
