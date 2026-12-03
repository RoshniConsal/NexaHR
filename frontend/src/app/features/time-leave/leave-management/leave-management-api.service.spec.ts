import {
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
} from 'vitest';

import { TestBed } from '@angular/core/testing';

import { provideHttpClient } from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import {
  LeaveManagementApiService,
} from './leave-management-api.service';

import type {
  LeaveDecisionRequest,
} from './leave-management.models';

describe('LeaveManagementApiService', () => {
  let api: LeaveManagementApiService;
  let http: HttpTestingController;

  const base = '/api/v1/leave-requests';
  const cancellations = '/api/v1/leave-cancellations';
  const id = '11111111-1111-1111-1111-111111111111';
  const rowVersion = 'AAAAAAAAAAA=';

  const draft = {
    leaveTypeId: id,
    startDate: '2026-12-10',
    endDate: '2026-12-12',
  };

  const decision: LeaveDecisionRequest = {
    decision: 'Approved',
    rowVersion,
    idempotencyKey: 'decision-key',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    api = TestBed.inject(LeaveManagementApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('API-126 previews leave eligibility', () => {
    api.preview(draft).subscribe();

    const req = http.expectOne(`${base}/preview`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(draft);

    req.flush({ isEligible: true });
  });

  it('API-127 preserves filters including false', () => {
    api.getRequests({
      scope: 'Inbox',
      status: 'Pending',
      year: 2026,
      requiresRevalidation: false,
      page: 2,
      pageSize: 20,
    }).subscribe();

    const req = http.expectOne(
      r => r.url === base,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('scope')).toBe('Inbox');
    expect(req.request.params.get('status')).toBe('Pending');
    expect(req.request.params.get('year')).toBe('2026');
    expect(req.request.params.get('requiresRevalidation')).toBe('false');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('20');

    req.flush({ items: [] });
  });

  it('API-128 submits own leave', () => {
    const body = { ...draft, reason: 'Personal leave' };

    api.createRequest(body).subscribe();

    const req = http.expectOne(base);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);

    req.flush({}, { status: 201, statusText: 'Created' });
  });

  it('API-129 reads exact request details', () => {
    api.getRequest(id).subscribe();

    const req = http.expectOne(`${base}/${id}`);

    expect(req.request.method).toBe('GET');

    req.flush({});
  });

  it('API-130 recalculates approval impact', () => {
    api.getApprovalImpact(id).subscribe();

    const req = http.expectOne(`${base}/${id}/impact-preview`);

    expect(req.request.method).toBe('GET');

    req.flush({});
  });

  it('API-131 sends version and idempotency key', () => {
    api.decideRequest(id, decision).subscribe();

    const req = http.expectOne(`${base}/${id}/decisions`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(decision);
    expect(req.request.headers.get('Idempotency-Key')).toBe(decision.idempotencyKey);

    req.flush({});
  });

  it('API-132 withdraws pending leave', () => {
    api.withdrawRequest(id, { rowVersion }).subscribe();

    const req = http.expectOne(
      `${base}/${id}/pending-cancellation`,
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ rowVersion });

    req.flush({});
  });

  it('API-133 creates a cancellation request', () => {
    const body = { reason: 'Plans changed', rowVersion };

    api.createCancellation(id, body).subscribe();

    const req = http.expectOne(
      `${base}/${id}/cancellation-requests`,
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);

    req.flush({});
  });

  it('API-134 reads cancellation details', () => {
    api.getCancellation(id).subscribe();

    const req = http.expectOne(`${cancellations}/${id}`);

    expect(req.request.method).toBe('GET');

    req.flush({});
  });

  it('API-135 decides exact cancellation', () => {
    api.decideCancellation(id, decision).subscribe();

    const req = http.expectOne(
      `${cancellations}/${id}/decisions`,
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(decision);
    expect(req.request.headers.get('Idempotency-Key')).toBe(decision.idempotencyKey);

    req.flush({});
  });

  it('preserves backend concurrency conflicts', () => {
    let status = 0;

    api.decideRequest(id, decision).subscribe({
      error: error => { status = error.status; },
    });

    const req = http.expectOne(`${base}/${id}/decisions`);

    req.flush(
      { errorCode: 'CONFLICT', message: 'Record changed' },
      { status: 409, statusText: 'Conflict' },
    );

    expect(status).toBe(409);
  });
});
