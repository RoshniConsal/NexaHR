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

import {
  DepartmentsApiService,
} from './departments-api.service';

import type {
  DepartmentResponse,
  DepartmentListResponse,
  DepartmentOperationResponse,
} from '../models/departments.models';

describe('DepartmentsApiService', () => {
  let service: DepartmentsApiService;
  let http: HttpTestingController;

  const base = '/api/v1/departments';

  const id = '11111111-1111-4111-8111-111111111111';
  const version = 'AAAAAAAAAAE=';

  const department: DepartmentResponse = {
    departmentId: id,
    name: 'Engineering',
    description: 'Software engineering',
    isArchived: false,
    createdAtUtc: '2026-12-01T10:00:00Z',
    updatedAtUtc: null,
    archivedAtUtc: null,
    rowVersion: version,
  };

  const list: DepartmentListResponse = {
    items: [department],
    page: 1,
    pageSize: 20,
    totalCount: 1,
  };

  const success: DepartmentOperationResponse = {
    success: true,
    code: 'success',
    message: 'Department operation completed.',
    department,
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(DepartmentsApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('creates the department API service', () => {
    expect(service).toBeTruthy();
  });

  it('gets departments using API-023', () => {
    service.getDepartments().subscribe(result => {
      expect(result).toEqual(list);
    });

    const req = http.expectOne(base);

    expect(req.request.method).toBe('GET');
    expect(req.request.body).toBeNull();

    req.flush(list);
  });

  it('sends exact search and pagination parameters', () => {
    service.getDepartments({
      search: '  Engineering  ',
      includeArchived: true,
      page: 2,
      pageSize: 20,
    }).subscribe();

    const req = http.expectOne(
      request => request.url === base,
    );

    expect(req.request.params.get('search'))
      .toBe('Engineering');

    expect(req.request.params.get('includeArchived'))
      .toBe('true');

    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('20');

    req.flush(list);
  });

  it('preserves an explicit false archived filter', () => {
    service.getDepartments({
      includeArchived: false,
    }).subscribe();

    const req = http.expectOne(
      request => request.url === base,
    );

    expect(req.request.params.get('includeArchived'))
      .toBe('false');

    req.flush(list);
  });

  it('omits blank search parameters', () => {
    service.getDepartments({
      search: '   ',
    }).subscribe();

    const req = http.expectOne(base);

    expect(req.request.params.has('search')).toBe(false);

    req.flush(list);
  });

  it('preserves special characters in search parameters', () => {
    service.getDepartments({
      search: 'Research & Development',
    }).subscribe();

    const req = http.expectOne(
      request => request.url === base,
    );

    expect(req.request.params.get('search'))
      .toBe('Research & Development');

    req.flush(list);
  });

  it('preserves an empty paginated result', () => {
    const empty: DepartmentListResponse = {
      items: [],
      page: 1,
      pageSize: 20,
      totalCount: 0,
    };

    service.getDepartments().subscribe(result => {
      expect(result).toEqual(empty);
    });

    http.expectOne(base).flush(empty);
  });

  it('creates a department using API-024', () => {
    service.createDepartment({
      name: 'Engineering',
      description: 'Software engineering',
    }).subscribe(result => {
      expect(result).toEqual(success);
    });

    const req = http.expectOne(base);

    expect(req.request.method).toBe('POST');

    expect(req.request.body).toEqual({
      name: 'Engineering',
      description: 'Software engineering',
    });

    req.flush(success, {
      status: 201,
      statusText: 'Created',
    });
  });

  it('trims department creation fields', () => {
    service.createDepartment({
      name: ' Engineering ',
      description: ' Software engineering ',
    }).subscribe();

    const req = http.expectOne(base);

    expect(req.request.body).toEqual({
      name: 'Engineering',
      description: 'Software engineering',
    });

    req.flush(success);
  });

  it('omits an undefined creation description', () => {
    service.createDepartment({
      name: 'Engineering',
    }).subscribe();

    const req = http.expectOne(base);

    expect(req.request.body).toEqual({
      name: 'Engineering',
    });

    req.flush(success);
  });

  it('normalizes a blank creation description to null', () => {
    service.createDepartment({
      name: 'Engineering',
      description: '  ',
    }).subscribe();

    const req = http.expectOne(base);

    expect(req.request.body.description).toBeNull();

    req.flush(success);
  });

  it('updates a department using API-025', () => {
    service.updateDepartment(id, {
      name: 'Platform Engineering',
      description: 'Platform development',
      rowVersion: version,
    }).subscribe(result => {
      expect(result).toEqual(success);
    });

    const req = http.expectOne(`${base}/${id}`);

    expect(req.request.method).toBe('PATCH');

    expect(req.request.body).toEqual({
      name: 'Platform Engineering',
      description: 'Platform development',
      rowVersion: version,
    });

    req.flush(success);
  });

  it('omits unchanged optional update fields', () => {
    service.updateDepartment(id, {
      name: ' Engineering ',
      rowVersion: version,
    }).subscribe();

    const req = http.expectOne(`${base}/${id}`);

    expect(req.request.body).toEqual({
      name: 'Engineering',
      rowVersion: version,
    });

    req.flush(success);
  });

  it('supports explicit description clearing', () => {
    service.updateDepartment(id, {
      clearDescription: true,
      rowVersion: version,
    }).subscribe();

    const req = http.expectOne(`${base}/${id}`);

    expect(req.request.body).toEqual({
      clearDescription: true,
      rowVersion: version,
    });

    req.flush(success);
  });

  it('preserves an explicit false clearDescription value', () => {
    service.updateDepartment(id, {
      description: 'New description',
      clearDescription: false,
      rowVersion: version,
    }).subscribe();

    const req = http.expectOne(`${base}/${id}`);

    expect(req.request.body.clearDescription).toBe(false);

    req.flush(success);
  });

  it('preserves null optional update fields', () => {
    service.updateDepartment(id, {
      name: null,
      description: null,
      rowVersion: version,
    }).subscribe();

    const req = http.expectOne(`${base}/${id}`);

    expect(req.request.body).toEqual({
      name: null,
      description: null,
      rowVersion: version,
    });

    req.flush(success);
  });

  it('preserves RowVersion during department updates', () => {
    const latest = 'AQIDBAUGBwg=';

    service.updateDepartment(id, {
      name: 'Engineering',
      rowVersion: latest,
    }).subscribe();

    const req = http.expectOne(`${base}/${id}`);

    expect(req.request.body.rowVersion).toBe(latest);

    req.flush(success);
  });

  it('excludes unexpected department update fields', () => {
    const input = {
      name: 'Engineering',
      rowVersion: version,
      isArchived: true,
      departmentId: 'different-id',
    };

    service.updateDepartment(id, input).subscribe();

    const req = http.expectOne(`${base}/${id}`);

    expect(req.request.body).toEqual({
      name: 'Engineering',
      rowVersion: version,
    });

    req.flush(success);
  });

  it('encodes the department identifier in the URL', () => {
    const unsafeId = 'example/id';

    service.updateDepartment(unsafeId, {
      name: 'Engineering',
      rowVersion: version,
    }).subscribe();

    const req = http.expectOne(
      `${base}/example%2Fid`,
    );

    expect(req.request.method).toBe('PATCH');

    req.flush(success);
  });

  it('archives a department using API-026', () => {
    const archived: DepartmentOperationResponse = {
      ...success,
      department: {
        ...department,
        isArchived: true,
        archivedAtUtc: '2026-12-02T10:00:00Z',
        rowVersion: 'AAAAAAAAAAI=',
      },
    };

    service.archiveDepartment(id, {
      reason: '  Department restructuring  ',
      rowVersion: version,
    }).subscribe(result => {
      expect(result).toEqual(archived);
    });

    const req = http.expectOne(
      `${base}/${id}/archive`,
    );

    expect(req.request.method).toBe('POST');

    expect(req.request.body).toEqual({
      reason: 'Department restructuring',
      rowVersion: version,
    });

    req.flush(archived);
  });

  it('preserves duplicate department conflicts', () => {
    const error = {
      success: false,
      code: 'duplicate_department',
      message: 'Department already exists.',
    };

    service.createDepartment({
      name: 'Engineering',
    }).subscribe({
      next: () => {
        throw new Error('Unexpected success');
      },
      error: response => {
        expect(response.status).toBe(409);
        expect(response.error).toEqual(error);
      },
    });

    http.expectOne(base).flush(error, {
      status: 409,
      statusText: 'Conflict',
    });
  });

  it('preserves department concurrency conflicts', () => {
    const error = {
      success: false,
      code: 'concurrency_conflict',
      message: 'Reload department.',
    };

    service.updateDepartment(id, {
      name: 'Engineering',
      rowVersion: version,
    }).subscribe({
      next: () => {
        throw new Error('Unexpected success');
      },
      error: response => {
        expect(response.status).toBe(409);
        expect(response.error).toEqual(error);
      },
    });

    http.expectOne(`${base}/${id}`).flush(error, {
      status: 409,
      statusText: 'Conflict',
    });
  });

  it.each([
    'active_employee_references',
    'open_vacancy_references',
    'pending_application_references',
    'already_archived',
  ])('preserves archive restriction %s', code => {
    const error = {
      success: false,
      code,
      message: 'Department cannot be archived.',
    };

    service.archiveDepartment(id, {
      reason: 'Department restructuring',
      rowVersion: version,
    }).subscribe({
      next: () => {
        throw new Error('Unexpected success');
      },
      error: response => {
        expect(response.status).toBe(409);
        expect(response.error).toEqual(error);
      },
    });

    http.expectOne(
      `${base}/${id}/archive`,
    ).flush(error, {
      status: 409,
      statusText: 'Conflict',
    });
  });

  it('preserves forbidden department responses', () => {
    service.getDepartments().subscribe({
      next: () => {
        throw new Error('Unexpected success');
      },
      error: response => {
        expect(response.status).toBe(403);
      },
    });

    http.expectOne(base).flush(null, {
      status: 403,
      statusText: 'Forbidden',
    });
  });

  it('preserves department not-found responses', () => {
    service.updateDepartment(id, {
      name: 'Engineering',
      rowVersion: version,
    }).subscribe({
      next: () => {
        throw new Error('Unexpected success');
      },
      error: response => {
        expect(response.status).toBe(404);
      },
    });

    http.expectOne(`${base}/${id}`).flush({
      success: false,
      code: 'not_found',
    }, {
      status: 404,
      statusText: 'Not Found',
    });
  });
});
