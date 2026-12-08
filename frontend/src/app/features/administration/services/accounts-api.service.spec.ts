import { provideHttpClient } from '@angular/common/http';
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
  vi,
} from 'vitest';

import { AccountsApiService } from './accounts-api.service';

describe('AccountsApiService', () => {
  let service: AccountsApiService;
  let http: HttpTestingController;

  const endpoint = '/api/v1/accounts';
  const id = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(AccountsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('creates the service', () => {
    expect(service).toBeTruthy();
  });

  it('requests the accounts list', () => {
    const result = vi.fn();

    service.getAccounts().subscribe(result);

    const req = http.expectOne(endpoint);

    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys()).toEqual([]);

    const response = {
      items: [],
      page: 1,
      pageSize: 20,
      totalCount: 0,
    };

    req.flush(response);

    expect(result).toHaveBeenCalledWith(response);
  });

  it('sends supported account filters', () => {
    service.getAccounts({
      search: '  Example  ',
      role: 'Employee',
      isActive: false,
      page: 2,
      pageSize: 10,
    }).subscribe();

    const req = http.expectOne(
      r => r.url === endpoint,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('search')).toBe('Example');
    expect(req.request.params.get('role')).toBe('Employee');
    expect(req.request.params.get('isActive')).toBe('false');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('10');

    req.flush({});
  });

  it('omits blank search filters', () => {
    service.getAccounts({
      search: '   ',
    }).subscribe();

    const req = http.expectOne(endpoint);

    expect(req.request.params.has('search')).toBe(false);

    req.flush({});
  });

  it('requests an individual account', () => {
    service.getAccount(id).subscribe();

    const req = http.expectOne(`${endpoint}/${id}`);

    expect(req.request.method).toBe('GET');

    req.flush({ accountId: id });
  });

  it('encodes account identifiers', () => {
    service.getAccount('a/b').subscribe();

    const req = http.expectOne(`${endpoint}/a%2Fb`);

    expect(req.request.method).toBe('GET');

    req.flush({});
  });

  it('sends an account deactivation request', () => {
    service.changeStatus(id, {
      isActive: false,
      reason: '  Test reason  ',
    }).subscribe();

    const req = http.expectOne(
      `${endpoint}/${id}/status-changes`,
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      isActive: false,
      reason: 'Test reason',
    });

    req.flush({ success: true });
  });

  it('sends an account activation request', () => {
    service.changeStatus(id, {
      isActive: true,
      reason: 'Restore access',
    }).subscribe();

    const req = http.expectOne(
      `${endpoint}/${id}/status-changes`,
    );

    expect(req.request.body).toEqual({
      isActive: true,
      reason: 'Restore access',
    });

    req.flush({ success: true });
  });

  it('propagates forbidden responses', () => {
    const error = vi.fn();

    service.getAccounts().subscribe({ error });

    http.expectOne(endpoint).flush(
      { message: 'Access denied.' },
      { status: 403, statusText: 'Forbidden' },
    );

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ status: 403 }),
    );
  });

  it('preserves unsuccessful operation responses', () => {
    const result = vi.fn();

    service.changeStatus(id, {
      isActive: false,
      reason: 'Test reason',
    }).subscribe(result);

    const response = {
      success: false,
      code: 'forbidden',
      message: 'Access denied.',
      account: null,
    };

    http.expectOne(
      `${endpoint}/${id}/status-changes`,
    ).flush(response);

    expect(result).toHaveBeenCalledWith(response);
  });
});
