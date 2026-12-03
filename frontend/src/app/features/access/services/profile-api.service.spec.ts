import {
  HttpErrorResponse,
  provideHttpClient,
} from '@angular/common/http';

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

import { ProfileApiService } from './profile-api.service';

import {
  MyProfileResponse,
  UpdateMyProfileRequest,
  UpdateMyProfileResponse,
} from '../models/profile.models';

describe('ProfileApiService', () => {
  let service: ProfileApiService;
  let http: HttpTestingController;

  const endpoint = '/api/v1/me';

  const profile: MyProfileResponse = {
    userId: 'test-user-id',
    fullName: 'Example User',
    email: 'example@example.test',
    phoneNumber: null,
    role: 'Candidate',
    emailConfirmed: true,
    isActive: true,
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: null,
  };

  const updated: UpdateMyProfileResponse = {
    success: true,
    message: 'Profile updated successfully.',
    profile: {
      ...profile,
      fullName: 'Updated User',
      updatedAtUtc: '2026-01-02T00:00:00Z',
    },
    errors: [],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(ProfileApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('creates the profile service', () => {
    expect(service).toBeTruthy();
  });

  it('loads the authenticated user profile', () => {
    const next = vi.fn();

    service.getMyProfile().subscribe(next);

    const request = http.expectOne(endpoint);

    expect(request.request.method).toBe('GET');
    expect(request.request.body).toBeNull();

    request.flush(profile);

    expect(next).toHaveBeenCalledWith(profile);
  });

  it('updates the full name using PATCH', () => {
    const next = vi.fn();

    service.updateMyProfile({
      fullName: 'Updated User',
    }).subscribe(next);

    const request = http.expectOne(endpoint);

    expect(request.request.method).toBe('PATCH');

    expect(request.request.body).toEqual({
      fullName: 'Updated User',
    });

    request.flush(updated);

    expect(next).toHaveBeenCalledWith(updated);
  });

  it('updates the phone number independently', () => {
    service.updateMyProfile({
      phoneNumber: '+94770000000',
    }).subscribe();

    const request = http.expectOne(endpoint);

    expect(request.request.method).toBe('PATCH');

    expect(request.request.body).toEqual({
      phoneNumber: '+94770000000',
    });

    request.flush(updated);
  });

  it('supports updating both permitted fields', () => {
    const body: UpdateMyProfileRequest = {
      fullName: 'Updated User',
      phoneNumber: '+94770000000',
    };

    service.updateMyProfile(body).subscribe();

    const request = http.expectOne(endpoint);

    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual(body);

    request.flush(updated);
  });

  it('excludes non-editable account properties', () => {
    const input = {
      fullName: 'Updated User',
      role: 'CEO',
      emailConfirmed: true,
      isActive: true,
      userId: 'another-user-id',
      email: 'another@example.test',
    };

    service.updateMyProfile(input).subscribe();

    const request = http.expectOne(endpoint);

    expect(request.request.body).toEqual({
      fullName: 'Updated User',
    });

    request.flush(updated);
  });

  it('preserves an explicitly supplied null field', () => {
    service.updateMyProfile({
      fullName: 'Updated User',
      phoneNumber: null,
    }).subscribe();

    const request = http.expectOne(endpoint);

    expect(request.request.body).toEqual({
      fullName: 'Updated User',
      phoneNumber: null,
    });

    request.flush(updated);
  });

  it('omits undefined fields from the request', () => {
    service.updateMyProfile({
      fullName: undefined,
      phoneNumber: '+94770000000',
    }).subscribe();

    const request = http.expectOne(endpoint);

    expect(request.request.body).toEqual({
      phoneNumber: '+94770000000',
    });

    request.flush(updated);
  });

  it('propagates unauthorized profile access', () => {
    const error = vi.fn();

    service.getMyProfile().subscribe({ error });

    const request = http.expectOne(endpoint);

    request.flush(null, {
      status: 401,
      statusText: 'Unauthorized',
    });

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 401,
      }),
    );
  });

  it('propagates backend validation errors', () => {
    const error = vi.fn();

    service.updateMyProfile({
      fullName: 'A',
    }).subscribe({ error });

    const request = http.expectOne(endpoint);

    request.flush({
      success: false,
      message: 'Profile update failed.',
      profile: null,
      errors: ['Invalid full name.'],
    }, {
      status: 400,
      statusText: 'Bad Request',
    });

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 400,
      }),
    );
  });

  it('does not convert unsuccessful responses into success', () => {
    const next = vi.fn();

    service.updateMyProfile({
      fullName: 'Updated User',
    }).subscribe(next);

    const request = http.expectOne(endpoint);

    const rejected: UpdateMyProfileResponse = {
      success: false,
      message: 'Profile update failed.',
      profile: null,
      errors: [],
    };

    request.flush(rejected);

    expect(next).toHaveBeenCalledWith(rejected);
  });

  it('propagates network failures', () => {
    const error = vi.fn();

    service.getMyProfile().subscribe({ error });

    const request = http.expectOne(endpoint);

    request.error(new ProgressEvent('error'));

    expect(error).toHaveBeenCalledWith(
      expect.any(HttpErrorResponse),
    );

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 0,
      }),
    );
  });
});
