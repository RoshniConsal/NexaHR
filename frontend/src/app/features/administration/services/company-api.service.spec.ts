import {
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
} from 'vitest';

import { CompanyApiService } from './company-api.service';

import type {
  CompanySettingsResponse,
  CompanySettingsOperationResponse,
  SupportContactResponse,
} from '../models/company.models';

describe('CompanyApiService', () => {
  let service: CompanyApiService;
  let http: HttpTestingController;

  const base = '/api/v1/company';

  const settings: CompanySettingsResponse = {
    companyName: 'Example Company',
    supportEmail: 'hr@example.test',
    supportPhone: '+94112345678',
    businessTimeZone: 'Asia/Colombo',
    isConfigured: true,
    updatedAtUtc: '2026-12-01T10:00:00Z',
    rowVersion: 'AAAAAAAAAAE=',
  };

  const updated: CompanySettingsOperationResponse = {
    success: true,
    code: 'success',
    message: 'Company settings updated successfully.',
    settings,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(CompanyApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('creates the company API service', () => {
    expect(service).toBeTruthy();
  });

  it('gets company settings using API-020', () => {
    service.getSettings().subscribe(result => {
      expect(result).toEqual(settings);
    });

    const req = http.expectOne(`${base}/settings`);

    expect(req.request.method).toBe('GET');
    expect(req.request.body).toBeNull();

    req.flush(settings);
  });

  it('preserves unconfigured company settings', () => {
    const response: CompanySettingsResponse = {
      companyName: null,
      supportEmail: null,
      supportPhone: null,
      businessTimeZone: 'Asia/Colombo',
      isConfigured: false,
      updatedAtUtc: null,
      rowVersion: null,
    };

    service.getSettings().subscribe(result => {
      expect(result).toEqual(response);
    });

    http.expectOne(`${base}/settings`).flush(response);
  });

  it('updates settings using the exact API-021 DTO', () => {
    service.updateSettings({
      companyName: 'Example Company',
      supportEmail: 'hr@example.test',
      supportPhone: '+94112345678',
      rowVersion: 'AAAAAAAAAAE=',
    }).subscribe(result => {
      expect(result).toEqual(updated);
    });

    const req = http.expectOne(`${base}/settings`);

    expect(req.request.method).toBe('PUT');

    expect(req.request.body).toEqual({
      companyName: 'Example Company',
      supportEmail: 'hr@example.test',
      supportPhone: '+94112345678',
      rowVersion: 'AAAAAAAAAAE=',
    });

    req.flush(updated);
  });

  it('trims editable company fields', () => {
    service.updateSettings({
      companyName: '  Example Company  ',
      supportEmail: ' hr@example.test ',
      supportPhone: ' +94112345678 ',
      rowVersion: 'AAAAAAAAAAE=',
    }).subscribe();

    const req = http.expectOne(`${base}/settings`);

    expect(req.request.body).toEqual({
      companyName: 'Example Company',
      supportEmail: 'hr@example.test',
      supportPhone: '+94112345678',
      rowVersion: 'AAAAAAAAAAE=',
    });

    req.flush(updated);
  });

  it('sends null RowVersion for initial setup', () => {
    service.updateSettings({
      companyName: 'Example Company',
    }).subscribe();

    const req = http.expectOne(`${base}/settings`);

    expect(req.request.body).toEqual({
      companyName: 'Example Company',
      supportEmail: null,
      supportPhone: null,
      rowVersion: null,
    });

    req.flush(updated);
  });

  it('supports explicitly clearing support contact fields', () => {
    service.updateSettings({
      companyName: 'Example Company',
      supportEmail: null,
      supportPhone: null,
      rowVersion: 'AAAAAAAAAAE=',
    }).subscribe();

    const req = http.expectOne(`${base}/settings`);

    expect(req.request.body.supportEmail).toBeNull();
    expect(req.request.body.supportPhone).toBeNull();

    req.flush(updated);
  });

  it('normalizes blank optional fields to null', () => {
    service.updateSettings({
      companyName: 'Example Company',
      supportEmail: '   ',
      supportPhone: '',
      rowVersion: 'AAAAAAAAAAE=',
    }).subscribe();

    const req = http.expectOne(`${base}/settings`);

    expect(req.request.body.supportEmail).toBeNull();
    expect(req.request.body.supportPhone).toBeNull();

    req.flush(updated);
  });

  it('preserves the supplied RowVersion exactly', () => {
    const version = 'AQIDBAUGBwg=';

    service.updateSettings({
      companyName: 'Example Company',
      rowVersion: version,
    }).subscribe();

    const req = http.expectOne(`${base}/settings`);

    expect(req.request.body.rowVersion).toBe(version);

    req.flush(updated);
  });

  it('does not submit read-only or unexpected fields', () => {
    const input = {
      companyName: 'Example Company',
      rowVersion: 'AAAAAAAAAAE=',
      businessTimeZone: 'UTC',
      updatedAtUtc: '2026-12-01T10:00:00Z',
      isConfigured: true,
    };

    service.updateSettings(input).subscribe();

    const req = http.expectOne(`${base}/settings`);

    expect(Object.keys(req.request.body).sort()).toEqual([
      'companyName',
      'rowVersion',
      'supportEmail',
      'supportPhone',
    ]);

    req.flush(updated);
  });

  it('preserves concurrency conflict responses', () => {
    const error = {
      success: false,
      code: 'concurrency_conflict',
      message: 'Reload company settings.',
    };

    service.updateSettings({
      companyName: 'Example Company',
      rowVersion: 'AAAAAAAAAAE=',
    }).subscribe({
      next: () => {
        throw new Error('Unexpected success');
      },
      error: response => {
        expect(response.status).toBe(409);
        expect(response.error).toEqual(error);
      },
    });

    http.expectOne(`${base}/settings`).flush(error, {
      status: 409,
      statusText: 'Conflict',
    });
  });

  it('preserves forbidden update responses', () => {
    service.updateSettings({
      companyName: 'Example Company',
    }).subscribe({
      next: () => {
        throw new Error('Unexpected success');
      },
      error: response => {
        expect(response.status).toBe(403);
      },
    });

    http.expectOne(`${base}/settings`).flush(null, {
      status: 403,
      statusText: 'Forbidden',
    });
  });

  it('gets support contact using API-022', () => {
    const response: SupportContactResponse = {
      isConfigured: true,
      supportEmail: 'hr@example.test',
      supportPhone: '+94112345678',
      message: 'Contact HR using the provided details.',
    };

    service.getSupportContact().subscribe(result => {
      expect(result).toEqual(response);
    });

    const req = http.expectOne(
      `${base}/support-contact`,
    );

    expect(req.request.method).toBe('GET');
    expect(req.request.body).toBeNull();

    req.flush(response);
  });

  it('preserves unconfigured support contact responses', () => {
    const response: SupportContactResponse = {
      isConfigured: false,
      supportEmail: null,
      supportPhone: null,
      message: 'Not configured',
    };

    service.getSupportContact().subscribe(result => {
      expect(result).toEqual(response);
    });

    http.expectOne(
      `${base}/support-contact`,
    ).flush(response);
  });
});
