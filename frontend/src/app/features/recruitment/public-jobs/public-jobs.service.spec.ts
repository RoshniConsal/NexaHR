import { provideHttpClient } from '@angular/common/http';

import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { TestBed } from '@angular/core/testing';

import { PublicJobsService } from './public-jobs.service';

import { PublicJobDetails, PublicJobListItem } from './public-jobs.models';

describe('PublicJobsService', () => {
  let service: PublicJobsService;
  let http: HttpTestingController;

  const job: PublicJobListItem = {
    jobId: '11111111-1111-4111-8111-111111111111',
    vacancyRevisionId: '22222222-2222-4222-8222-222222222222',
    title: 'Software Engineer',
    departmentName: 'Engineering',
    employmentType: 'FullTime',
    location: 'Jaffna',
    workMode: 'Hybrid',
    openings: 2,
    closingDate: '2027-01-15',
    publishedAtUtc: '2026-12-01T10:00:00Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(PublicJobsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('loads public jobs with default pagination', () => {
    service.list().subscribe((result) => {
      expect(result.totalCount).toBe(1);
      expect(result.items[0]).toEqual(job);
    });

    const request = http.expectOne((req) => req.url === '/api/v1/jobs');

    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('pageSize')).toBe('20');
    expect(request.request.headers.has('Authorization')).toBe(false);

    request.flush({
      page: 1,
      pageSize: 20,
      totalCount: 1,
      items: [job],
    });
  });

  it('sends supported search and filter parameters', () => {
    service
      .list({
        search: '  engineer  ',
        departmentId: 'department-id',
        employmentType: 'FullTime',
        workMode: 'Hybrid',
        page: 2,
        pageSize: 10,
      })
      .subscribe();

    const request = http.expectOne((req) => req.url === '/api/v1/jobs');

    const params = request.request.params;

    expect(params.get('search')).toBe('engineer');
    expect(params.get('departmentId')).toBe('department-id');
    expect(params.get('employmentType')).toBe('FullTime');
    expect(params.get('workMode')).toBe('Hybrid');
    expect(params.get('page')).toBe('2');
    expect(params.get('pageSize')).toBe('10');

    request.flush({
      page: 2,
      pageSize: 10,
      totalCount: 0,
      items: [],
    });
  });

  it('omits blank search and unused filters', () => {
    service
      .list({
        search: '   ',
      })
      .subscribe();

    const request = http.expectOne((req) => req.url === '/api/v1/jobs');

    expect(request.request.params.has('search')).toBe(false);
    expect(request.request.params.has('departmentId')).toBe(false);
    expect(request.request.params.has('workMode')).toBe(false);
    expect(request.request.params.has('employmentType')).toBe(false);

    request.flush({
      page: 1,
      pageSize: 20,
      totalCount: 0,
      items: [],
    });
  });

  it('loads public details for the exact job ID', () => {
    const details: PublicJobDetails = {
      ...job,
      description: 'Example test description',
      minimumExperienceYears: null,
      requiredSkills: ['Angular'],
      preferredSkills: ['C#'],
    };

    service.getDetails(job.jobId).subscribe((result) => {
      expect(result).toEqual(details);
    });

    const request = http.expectOne(`/api/v1/jobs/${job.jobId}`);

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.has('Authorization')).toBe(false);

    request.flush(details);
  });

  it('preserves the unavailable-job 404 response', () => {
    service.getDetails(job.jobId).subscribe({
      next: () => {
        throw new Error('Expected a 404 response');
      },
      error: (error) => {
        expect(error.status).toBe(404);
        expect(error.error.code).toBe('job_not_found');
      },
    });

    const request = http.expectOne(`/api/v1/jobs/${job.jobId}`);

    request.flush(
      {
        code: 'job_not_found',
        message: 'Job not found.',
      },
      {
        status: 404,
        statusText: 'Not Found',
      },
    );
  });

  it('preserves server errors for the UI', () => {
    service.list().subscribe({
      next: () => {
        throw new Error('Expected a server error');
      },
      error: (error) => {
        expect(error.status).toBe(503);
      },
    });

    const request = http.expectOne((req) => req.url === '/api/v1/jobs');

    request.flush(
      { message: 'Service unavailable' },
      {
        status: 503,
        statusText: 'Service Unavailable',
      },
    );
  });
});
