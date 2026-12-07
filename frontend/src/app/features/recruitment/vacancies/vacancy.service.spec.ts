import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { VacancyService } from './vacancy.service';
import type { CreateVacancyRequest, VacancyRevisionToken } from './vacancy.models';

describe('VacancyService', () => {
  let service: VacancyService;
  let http: HttpTestingController;

  const url = '/api/v1/vacancies';
  const id = '11111111-1111-4111-8111-111111111111';

  const token: VacancyRevisionToken = {
    vacancyRevisionId: '22222222-2222-4222-8222-222222222222',
    rowVersion: 'AAAAAAAAAAE=',
    revisionRowVersion: 'AAAAAAAAAAI=',
  };

  const draft: CreateVacancyRequest = {
    departmentId: '33333333-3333-4333-8333-333333333333',
    title: 'Software Engineer',
    employmentType: 'FullTime',
    openings: 2,
    location: 'Jaffna',
    workMode: 'Hybrid',
    description: 'Develop and maintain applications.',
    minimumExperienceYears: null,
    closingDate: '2027-01-15',
    hiringReason: 'Team expansion',
    requiredSkills: ['C#'],
    preferredSkills: ['Angular'],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(VacancyService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists vacancies with default pagination', () => {
    service.list().subscribe();

    const req = http.expectOne((r) => r.url === url && r.method === 'GET');

    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('20');

    req.flush({
      items: [],
      page: 1,
      pageSize: 20,
      totalCount: 0,
    });
  });

  it('passes supported vacancy filters', () => {
    service
      .list({
        search: ' Engineer ',
        status: 'PendingApproval',
        departmentId: draft.departmentId,
        page: 2,
        pageSize: 10,
      })
      .subscribe();

    const req = http.expectOne((r) => r.url === url);

    expect(req.request.params.get('search')).toBe('Engineer');
    expect(req.request.params.get('status')).toBe('PendingApproval');
    expect(req.request.params.get('departmentId')).toBe(draft.departmentId);
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('10');

    req.flush({ items: [], page: 2, pageSize: 10, totalCount: 0 });
  });

  it('omits blank search filters', () => {
    service.list({ search: '  ' }).subscribe();

    const req = http.expectOne((r) => r.url === url);

    expect(req.request.params.has('search')).toBe(false);
    req.flush({ items: [], page: 1, pageSize: 20, totalCount: 0 });
  });

  it('creates a vacancy draft', () => {
    service.create(draft).subscribe();

    const req = http.expectOne(url);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(draft);

    req.flush(
      {
        success: true,
        code: 'success',
        message: 'Created',
        vacancy: {
          vacancyId: id,
          vacancyRevisionId: token.vacancyRevisionId,
          revision: 1,
          title: draft.title,
          status: 'Draft',
          createdAtUtc: '2026-12-02T00:00:00Z',
        },
      },
      { status: 201, statusText: 'Created' },
    );
  });

  it('loads vacancy details', () => {
    service.getDetails(id).subscribe();

    const req = http.expectOne(`${url}/${id}`);
    expect(req.request.method).toBe('GET');
    req.flush({ vacancyId: id, criteria: [] });
  });

  it('rejects malformed interview criterion response data', () => {
    const errors: unknown[] = [];
    service.getDetails(id).subscribe({ error: (error: unknown) => errors.push(error) });
    http.expectOne(`${url}/${id}`).flush({
      vacancyId: id,
      criteria: [{ criterionId: id, kind: 'InterviewCriterion', label: 'Technical Knowledge', weight: '1' }],
    });

    expect(errors).toEqual([expect.any(Error)]);
  });

  it('updates the exact revision with both row versions', () => {
    const body = { ...draft, ...token };

    service.update(id, body).subscribe();

    const req = http.expectOne(`${url}/${id}`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual(body);
    req.flush({ success: true });
  });

  it('loads revision history', () => {
    service.getRevisions(id).subscribe();

    const req = http.expectOne(`${url}/${id}/revisions`);
    expect(req.request.method).toBe('GET');
    req.flush({ revisions: [] });
  });

  it('submits the exact revision', () => {
    service.submit(id, token).subscribe();

    const req = http.expectOne(`${url}/${id}/submissions`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(token);
    req.flush({ success: true });
  });

  it('sends CEO approval with the exact revision', () => {
    const body = {
      ...token,
      decision: 'Approved' as const,
      comment: null,
    };

    service.decide(id, body).subscribe();

    const req = http.expectOne(`${url}/${id}/decisions`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({ success: true });
  });

  it('preserves the CEO rejection comment', () => {
    const body = {
      ...token,
      decision: 'Rejected' as const,
      comment: 'Revise hiring requirements.',
    };

    service.decide(id, body).subscribe();

    const req = http.expectOne(`${url}/${id}/decisions`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({ success: true });
  });

  it('publishes the exact approved revision', () => {
    service.publish(id, token).subscribe();

    const req = http.expectOne(`${url}/${id}/publications`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(token);
    req.flush({ success: true });
  });

  it('closes a vacancy with a reason', () => {
    const body = {
      ...token,
      closureReason: 'Recruitment completed.',
    };

    service.close(id, body).subscribe();

    const req = http.expectOne(`${url}/${id}/closures`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    req.flush({ success: true });
  });

  it('loads active departments with pagination', () => {
    service.listDepartments(2, 100).subscribe();

    const req = http.expectOne((r) => r.url === '/api/v1/departments');

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('includeArchived')).toBe('false');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('100');

    req.flush({ items: [], page: 2, pageSize: 100, totalCount: 0 });
  });

  it('preserves concurrency conflicts without automatic retry', () => {
    let status = 0;
    let code = '';

    service.submit(id, token).subscribe({
      next: () => {
        throw new Error('Unexpected success');
      },
      error: (error) => {
        status = error.status;
        code = error.error.code;
      },
    });

    http.expectOne(`${url}/${id}/submissions`).flush(
      {
        success: false,
        code: 'concurrency_conflict',
        message: 'Reload and retry.',
      },
      { status: 409, statusText: 'Conflict' },
    );

    expect(status).toBe(409);
    expect(code).toBe('concurrency_conflict');
  });

  it('preserves forbidden responses', () => {
    let status = 0;

    service.list().subscribe({
      error: (error) => {
        status = error.status;
      },
    });

    http.expectOne((r) => r.url === url).flush(null, { status: 403, statusText: 'Forbidden' });

    expect(status).toBe(403);
  });
});
