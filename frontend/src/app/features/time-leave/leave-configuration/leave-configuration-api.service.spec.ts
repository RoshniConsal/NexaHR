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

import {
  LeaveConfigurationApiService,
} from './leave-configuration-api.service';

describe('LeaveConfigurationApiService', () => {
  let service: LeaveConfigurationApiService;
  let http: HttpTestingController;

  const base = '/api/v1';
  const employee = 'employee-1';
  const type = 'type-1';
  const version = 'AAAAAAAAAAA=';
  const path = `${base}/employees/${employee}`;
  const entitlement = `${path}/leave-entitlements/2026/${type}`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(LeaveConfigurationApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('API-035 lists active leave types', () => {
    service.getLeaveTypes().subscribe();

    const req = http.expectOne(
      r => r.url === `${base}/leave-types`,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('includeArchived')).toBe('false');
    req.flush([]);
  });

  it('API-035 supports archive and approval context filters', () => {
    service.getLeaveTypes(true, 'request-1').subscribe();

    const req = http.expectOne(
      r => r.url === `${base}/leave-types`,
    );

    expect(req.request.params.get('includeArchived')).toBe('true');
    expect(req.request.params.get('approvalRequestId')).toBe('request-1');
    req.flush([]);
  });

  it('API-036 creates a leave type', () => {
    const body = {
      name: 'Annual leave',
      description: null,
      isPaid: true,
      changeReason: 'Initial policy',
    };

    service.createLeaveType(body).subscribe();

    const req = http.expectOne(`${base}/leave-types`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({}, { status: 201, statusText: 'Created' });
  });

  it('API-037 updates using the exact row version', () => {
    const body = {
      name: 'Annual leave revised',
      clearDescription: true,
      changeReason: 'Policy revision',
      rowVersion: version,
    };

    service.updateLeaveType(type, body).subscribe();

    const req = http.expectOne(`${base}/leave-types/${type}`);

    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual(body);
    req.flush({});
  });

  it('API-038 archives without deleting history', () => {
    const body = {
      changeReason: 'Retired policy',
      rowVersion: version,
    };

    service.archiveLeaveType(type, body).subscribe();

    const req = http.expectOne(
      `${base}/leave-types/${type}/archive`,
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({});
  });

  it('API-039 filters entitlements', () => {
    service.getEntitlements({
      employeeId: employee,
      leaveTypeId: type,
      year: 2026,
    }).subscribe();

    const req = http.expectOne(
      r => r.url === `${base}/leave-entitlements`,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('employeeId')).toBe(employee);
    expect(req.request.params.get('leaveTypeId')).toBe(type);
    expect(req.request.params.get('year')).toBe('2026');
    req.flush([]);
  });

  it('API-040 preserves explicit zero allowance', () => {
    const body = {
      openingAllowanceDays: 0,
      reason: 'Explicit allocation',
    };

    service.setOpeningAllowance(
      employee, 2026, type, body,
    ).subscribe();

    const req = http.expectOne(entitlement);

    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(body);
    req.flush({});
  });

  it('API-041 sends signed adjustment and row version', () => {
    const body = {
      daysDelta: -2,
      reason: 'Manual correction',
      rowVersion: version,
    };

    service.adjustBalance(
      employee, 2026, type, body,
    ).subscribe();

    const req = http.expectOne(`${entitlement}/adjustments`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({});
  });

  it('API-042 reads scoped balances', () => {
    service.getBalances(employee, {
      year: 2026,
      approvalRequestId: 'request-1',
    }).subscribe();

    const req = http.expectOne(
      r => r.url === `${path}/leave-balances`,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('year')).toBe('2026');
    expect(req.request.params.get('approvalRequestId')).toBe('request-1');
    req.flush({
      employeeId: employee,
      leaveYear: 2026,
      balances: [],
    });
  });

  it('API-043 reads paginated ledger entries', () => {
    service.getLedger(employee, {
      year: 2026,
      leaveTypeId: type,
      page: 2,
      pageSize: 20,
      cancellationRequestId: 'cancellation-1',
    }).subscribe();

    const req = http.expectOne(
      r => r.url === `${path}/leave-ledger`,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('20');
    expect(req.request.params.get('leaveTypeId')).toBe(type);
    expect(req.request.params.get('cancellationRequestId'))
      .toBe('cancellation-1');

    req.flush({
      employeeId: employee,
      leaveYear: 2026,
      leaveTypeId: type,
      page: 2,
      pageSize: 20,
      totalCount: 0,
      entries: [],
    });
  });

  it('preserves backend concurrency errors', () => {
    let status = 0;

    service.adjustBalance(employee, 2026, type, {
      daysDelta: 1,
      reason: 'Adjustment',
      rowVersion: version,
    }).subscribe({
      error: error => { status = error.status; },
    });

    const req = http.expectOne(`${entitlement}/adjustments`);

    req.flush(
      { message: 'Conflict' },
      { status: 409, statusText: 'Conflict' },
    );

    expect(status).toBe(409);
  });
});
