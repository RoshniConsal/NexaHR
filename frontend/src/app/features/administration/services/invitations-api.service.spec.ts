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

import { InvitationsApiService } from './invitations-api.service';

describe('InvitationsApiService', () => {
  let service: InvitationsApiService;
  let http: HttpTestingController;

  const endpoint = '/api/v1/invitations';
  const id = '22222222-2222-4222-8222-222222222222';
  const token = 'synthetic-unit-test-token';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(InvitationsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('creates the service', () => {
    expect(service).toBeTruthy();
  });

  it('requests the invitation list', () => {
    service.getInvitations().subscribe();

    const req = http.expectOne(endpoint);

    expect(req.request.method).toBe('GET');

    req.flush({
      items: [],
      page: 1,
      pageSize: 20,
      totalCount: 0,
    });
  });

  it('sends supported invitation filters', () => {
    service.getInvitations({
      search: '  example  ',
      role: 'Candidate',
      status: 'Pending',
      page: 2,
      pageSize: 10,
    }).subscribe();

    const req = http.expectOne(
      r => r.url === endpoint,
    );

    expect(req.request.params.get('search')).toBe('example');
    expect(req.request.params.get('role')).toBe('Candidate');
    expect(req.request.params.get('status')).toBe('Pending');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('10');

    req.flush({});
  });

  it('omits blank search filters', () => {
    service.getInvitations({
      search: '   ',
    }).subscribe();

    const req = http.expectOne(endpoint);

    expect(req.request.params.has('search')).toBe(false);

    req.flush({});
  });

  it('issues an invitation using the expected body', () => {
    service.issue({
      email: '  candidate@example.test  ',
      role: 'Candidate',
    }).subscribe();

    const req = http.expectOne(endpoint);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      email: 'candidate@example.test',
      role: 'Candidate',
    });

    req.flush({
      success: true,
      emailQueued: true,
    });
  });

  it('reissues an invitation with a reason', () => {
    service.reissue(id, {
      reason: '  Previous invitation expired  ',
    }).subscribe();

    const req = http.expectOne(
      `${endpoint}/${id}/reissues`,
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      reason: 'Previous invitation expired',
    });

    req.flush({ success: true });
  });

  it('revokes an invitation with a reason', () => {
    service.revoke(id, {
      reason: '  Invitation no longer required  ',
    }).subscribe();

    const req = http.expectOne(
      `${endpoint}/${id}/revocations`,
    );

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      reason: 'Invitation no longer required',
    });

    req.flush({ success: true });
  });

  it('previews an invitation using a POST body', () => {
    service.preview({ token }).subscribe();

    const req = http.expectOne(`${endpoint}/preview`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ token });
    expect(req.request.params.keys()).toEqual([]);

    req.flush({
      isValid: true,
      maskedEmail: 'c***@example.test',
      role: 'Candidate',
    });
  });

  it('accepts an invitation for an existing identity', () => {
    service.accept({ token }).subscribe();

    const req = http.expectOne(`${endpoint}/accept`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ token });

    req.flush({ success: true });
  });

  it('sends new account acceptance credentials', () => {
    service.accept({
      token,
      fullName: '  Example Candidate  ',
      password: 'SyntheticTest#123',
      confirmPassword: 'SyntheticTest#123',
    }).subscribe();

    const req = http.expectOne(`${endpoint}/accept`);

    expect(req.request.body).toEqual({
      token,
      fullName: 'Example Candidate',
      password: 'SyntheticTest#123',
      confirmPassword: 'SyntheticTest#123',
    });

    req.flush({ success: true });
  });

  it('does not trim passwords or invitation tokens', () => {
    service.accept({
      token: ' test-token ',
      password: ' TestPassword#123 ',
      confirmPassword: ' TestPassword#123 ',
    }).subscribe();

    const req = http.expectOne(`${endpoint}/accept`);

    expect(req.request.body).toEqual({
      token: ' test-token ',
      password: ' TestPassword#123 ',
      confirmPassword: ' TestPassword#123 ',
    });

    req.flush({ success: true });
  });

  it('preserves invalid invitation preview responses', () => {
    const result = vi.fn();

    service.preview({ token }).subscribe(result);

    const response = {
      isValid: false,
      message: 'Invitation is invalid or unavailable.',
      maskedEmail: null,
      role: null,
      expiresAtUtc: null,
    };

    http.expectOne(
      `${endpoint}/preview`,
    ).flush(response);

    expect(result).toHaveBeenCalledWith(response);
  });

  it('propagates sign-in-required responses', () => {
    const error = vi.fn();

    service.accept({ token }).subscribe({ error });

    http.expectOne(`${endpoint}/accept`).flush(
      {
        success: false,
        code: 'sign_in_required',
      },
      {
        status: 401,
        statusText: 'Unauthorized',
      },
    );

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 401,
        error: expect.objectContaining({
          code: 'sign_in_required',
        }),
      }),
    );
  });

  it('propagates forbidden invitation operations', () => {
    const error = vi.fn();

    service.issue({
      email: 'example@example.test',
      role: 'CEO',
    }).subscribe({ error });

    http.expectOne(endpoint).flush(
      {
        success: false,
        code: 'forbidden',
      },
      {
        status: 403,
        statusText: 'Forbidden',
      },
    );

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ status: 403 }),
    );
  });
});
