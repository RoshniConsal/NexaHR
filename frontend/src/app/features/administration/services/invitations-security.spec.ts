import {
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { authInterceptor } from '../../../core/auth/auth.interceptor';
import type { UserProfile } from '../../../core/auth/auth.models';

import { InvitationsApiService } from './invitations-api.service';

describe('Invitation API security', () => {
  let service: InvitationsApiService;
  let http: HttpTestingController;

  const endpoint = '/api/v1/invitations';
  const token = 'synthetic-invitation-token';

  const identity: UserProfile = {
    userId: 'synthetic-user-id',
    fullName: 'Example User',
    email: 'user@example.test',
    phoneNumber: null,
    role: 'Employee',
    emailConfirmed: true,
    isActive: true,
  };

  const profile = signal<UserProfile | null>(null);
  const accessToken = vi.fn();
  const clear = vi.fn();
  const navigateByUrl = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();

    profile.set(null);
    accessToken.mockReturnValue(of(null));
    navigateByUrl.mockResolvedValue(true);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([authInterceptor]),
        ),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            profile,
            accessToken,
            clear,
            getSessionGeneration: () => 0,
            isAuthenticated: () => profile() !== null,
          },
        },
        {
          provide: Router,
          useValue: { navigateByUrl },
        },
      ],
    });

    service = TestBed.inject(InvitationsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  function authenticate(): void {
    profile.set({ ...identity });

    accessToken.mockReturnValue(
      of('synthetic-access-token'),
    );
  }

  it('previews anonymously without bearer credentials', () => {
    service.preview({ token }).subscribe();

    const req = http.expectOne(`${endpoint}/preview`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ token });
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(accessToken).not.toHaveBeenCalled();

    req.flush({ isValid: true });
  });

  it('does not attach an existing session to preview', () => {
    authenticate();

    service.preview({ token }).subscribe();

    const req = http.expectOne(`${endpoint}/preview`);

    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(accessToken).not.toHaveBeenCalled();

    req.flush({ isValid: true });
  });

  it('accepts anonymously without bearer credentials', () => {
    service.accept({ token }).subscribe();

    const req = http.expectOne(`${endpoint}/accept`);

    expect(req.request.body).toEqual({ token });
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(accessToken).not.toHaveBeenCalled();

    req.flush({ success: true });
  });

  it('preserves sign-in-required without redirecting', () => {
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

    expect(clear).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('attaches the current authenticated bearer token', () => {
    authenticate();

    service.accept({ token }).subscribe();

    const req = http.expectOne(`${endpoint}/accept`);

    expect(req.request.headers.get('Authorization')).toBe(
      'Bearer synthetic-access-token',
    );

    expect(req.request.body).toEqual({ token });

    req.flush({ success: true });
  });

  it('blocks authenticated acceptance without an access token', () => {
    authenticate();
    accessToken.mockReturnValue(of(null));

    const error = vi.fn();

    service.accept({ token }).subscribe({ error });

    http.expectNone(`${endpoint}/accept`);

    expect(error).toHaveBeenCalled();
  });

  it('does not fall back to anonymous after refresh failure', () => {
    authenticate();

    accessToken.mockReturnValue(
      throwError(() => new Error('Session unavailable')),
    );

    const error = vi.fn();

    service.accept({ token }).subscribe({ error });

    http.expectNone(`${endpoint}/accept`);

    expect(error).toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('blocks acceptance when account identity changes', () => {
    authenticate();

    const pending = new Subject<string | null>();

    accessToken.mockReturnValue(pending);

    const error = vi.fn();

    service.accept({ token }).subscribe({ error });

    profile.set({
      ...identity,
      userId: 'different-user-id',
    });

    pending.next('synthetic-access-token');
    pending.complete();

    http.expectNone(`${endpoint}/accept`);

    expect(error).toHaveBeenCalled();
  });

  it('blocks acceptance when the current role changes', () => {
    authenticate();

    const pending = new Subject<string | null>();

    accessToken.mockReturnValue(pending);

    const error = vi.fn();

    service.accept({ token }).subscribe({ error });

    profile.set({
      ...identity,
      role: 'Candidate',
    });

    pending.next('synthetic-access-token');
    pending.complete();

    http.expectNone(`${endpoint}/accept`);

    expect(error).toHaveBeenCalled();
  });

  it('blocks acceptance when the session disappears', () => {
    authenticate();

    const pending = new Subject<string | null>();

    accessToken.mockReturnValue(pending);

    const error = vi.fn();

    service.accept({ token }).subscribe({ error });

    profile.set(null);

    pending.next('synthetic-access-token');
    pending.complete();

    http.expectNone(`${endpoint}/accept`);

    expect(error).toHaveBeenCalled();
  });

  it('blocks an inactive account', () => {
    profile.set({
      ...identity,
      isActive: false,
    });

    const error = vi.fn();

    service.accept({ token }).subscribe({ error });

    http.expectNone(`${endpoint}/accept`);

    expect(error).toHaveBeenCalled();
    expect(accessToken).not.toHaveBeenCalled();
  });

  it('blocks an unverified account', () => {
    profile.set({
      ...identity,
      emailConfirmed: false,
    });

    const error = vi.fn();

    service.accept({ token }).subscribe({ error });

    http.expectNone(`${endpoint}/accept`);

    expect(error).toHaveBeenCalled();
    expect(accessToken).not.toHaveBeenCalled();
  });

  it('preserves invalid preview HTTP 400 responses', () => {
    const error = vi.fn();

    service.preview({ token }).subscribe({ error });

    http.expectOne(`${endpoint}/preview`).flush(
      {
        isValid: false,
        message: 'Invitation is unavailable.',
      },
      {
        status: 400,
        statusText: 'Bad Request',
      },
    );

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 400,
        error: expect.objectContaining({
          isValid: false,
        }),
      }),
    );

    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('preserves identity mismatch without navigation', () => {
    authenticate();

    const error = vi.fn();

    service.accept({ token }).subscribe({ error });

    http.expectOne(`${endpoint}/accept`).flush(
      {
        success: false,
        code: 'identity_mismatch',
      },
      {
        status: 403,
        statusText: 'Forbidden',
      },
    );

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 403,
        error: expect.objectContaining({
          code: 'identity_mismatch',
        }),
      }),
    );

    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('does not retry an invalid bearer request anonymously', () => {
    authenticate();

    const error = vi.fn();

    service.accept({ token }).subscribe({ error });

    http.expectOne(`${endpoint}/accept`).flush(
      null,
      {
        status: 401,
        statusText: 'Unauthorized',
      },
    );

    http.expectNone(`${endpoint}/accept`);

    expect(error).toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('preserves new account credential values', () => {
    service.accept({
      token,
      fullName: '  Example User  ',
      password: ' Synthetic#123 ',
      confirmPassword: ' Synthetic#123 ',
    }).subscribe();

    const req = http.expectOne(`${endpoint}/accept`);

    expect(req.request.body).toEqual({
      token,
      fullName: 'Example User',
      password: ' Synthetic#123 ',
      confirmPassword: ' Synthetic#123 ',
    });

    expect(req.request.params.keys()).toEqual([]);

    req.flush({ success: true });
  });

  it('preserves the shared interceptor for admin requests', () => {
    authenticate();

    profile.set({
      ...identity,
      role: 'HRManager',
    });

    service.getInvitations().subscribe();

    const req = http.expectOne(endpoint);

    expect(req.request.headers.get('Authorization')).toBe(
      'Bearer synthetic-access-token',
    );

    req.flush({
      items: [],
      page: 1,
      pageSize: 20,
      totalCount: 0,
    });
  });

  it('preserves shared admin unauthorized handling', () => {
    authenticate();

    profile.set({
      ...identity,
      role: 'HRManager',
    });

    const error = vi.fn();

    service.getInvitations().subscribe({ error });

    http.expectOne(endpoint).flush(
      null,
      {
        status: 401,
        statusText: 'Unauthorized',
      },
    );

    expect(error).toHaveBeenCalled();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(navigateByUrl).toHaveBeenCalledWith('/login');
  });
});
