import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ApplicationService } from './application.service';
import { SUBMISSION_CONSENT_VERSION, SubmitApplicationRequest } from './application.models';

const URL = '/api/v1/applications';
const ID = '11111111-1111-4111-8111-111111111111';
const VACANCY = '22222222-2222-4222-8222-222222222222';
const REVISION = '33333333-3333-4333-8333-333333333333';
const DOCUMENT = '44444444-4444-4444-8444-444444444444';
const POLICY = '55555555-5555-4555-8555-555555555555';
const ROW = 'AAAAAAAAAAE=';
const NEXT_ROW = 'AAAAAAAAAAI=';

const submission: SubmitApplicationRequest = {
  vacancyId: VACANCY,
  vacancyRevisionId: REVISION,
  documentId: DOCUMENT,
  consentGranted: true,
  consentTextVersion: SUBMISSION_CONSENT_VERSION,
};

const record = {
  applicationId: ID,
  vacancyId: VACANCY,
  vacancyRevisionId: REVISION,
  documentId: DOCUMENT,
  jobTitle: 'Verification Developer',
  stage: 'Applied',
  appliedAtUtc: '2026-12-02T12:00:00Z',
  updatedAtUtc: null,
  rowVersion: ROW,
};

const details = {
  ...record,
  departmentName: 'Engineering',
  candidateUserId: null,
  candidateName: null,
  aiConsents: [],
  aiConsentPolicy: null,
};

const emptyList = {
  items: [],
  page: 1,
  pageSize: 20,
  totalCount: 0,
};

describe('ApplicationService', () => {
  let service: ApplicationService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(ApplicationService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists applications with default pagination', () => {
    service.list().subscribe((result) => {
      expect(result).toEqual(emptyList);
    });

    const req = http.expectOne((r) => r.url === URL);

    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('page')).toBe('1');
    expect(req.request.params.get('pageSize')).toBe('20');

    req.flush(emptyList);
  });

  it('uses exact vacancy and stage filters', () => {
    service
      .list({
        vacancyId: VACANCY,
        stage: ' Applied ',
        search: ' Developer ',
        page: 2,
        pageSize: 10,
      })
      .subscribe();

    const req = http.expectOne((r) => r.url === URL);

    expect(req.request.params.get('vacancyId')).toBe(VACANCY);
    expect(req.request.params.get('stage')).toBe('Applied');
    expect(req.request.params.get('search')).toBe('Developer');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('pageSize')).toBe('10');

    req.flush(emptyList);
  });

  it('omits empty optional filters', () => {
    service
      .list({
        search: '   ',
        stage: ' ',
      })
      .subscribe();

    const req = http.expectOne((r) => r.url === URL);

    expect(req.request.params.has('search')).toBe(false);
    expect(req.request.params.has('stage')).toBe(false);
    expect(req.request.params.has('vacancyId')).toBe(false);

    req.flush(emptyList);
  });

  it('does not send an owner identity filter', () => {
    service.list().subscribe();

    const req = http.expectOne((r) => r.url === URL);

    expect(req.request.params.has('ownerUserId')).toBe(false);
    expect(req.request.params.has('candidateUserId')).toBe(false);

    req.flush(emptyList);
  });

  it('submits exact vacancy revision and CV identifiers', () => {
    service.submit(submission).subscribe();

    const req = http.expectOne(URL);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(submission);

    req.flush(
      {
        success: true,
        code: 'application_submitted',
        message: 'Submitted.',
        application: record,
      },
      {
        status: 201,
        statusText: 'Created',
      },
    );
  });

  it('keeps recruitment consent separate from AI consent', () => {
    service.submit(submission).subscribe();

    const req = http.expectOne(URL);

    expect(req.request.body.consentGranted).toBe(true);
    expect(req.request.body.consentTextVersion).toBe('submission-dev-v1');
    expect(req.request.body).not.toHaveProperty('aiConsent');
    expect(req.request.body).not.toHaveProperty('provider');

    req.flush({
      success: true,
      application: record,
    });
  });

  it('preserves the submission response envelope', () => {
    const response = {
      success: true,
      code: 'application_submitted',
      message: 'Submitted.',
      application: record,
    };

    service.submit(submission).subscribe((result) => {
      expect(result).toEqual(response);
    });

    http.expectOne(URL).flush(response);
  });

  it('loads details by exact application ID', () => {
    service.getDetails(ID).subscribe((result) => {
      expect(result).toEqual(details);
    });

    const req = http.expectOne(`${URL}/${ID}`);

    expect(req.request.method).toBe('GET');

    req.flush(details);
  });

  it('encodes application IDs in paths', () => {
    service.getDetails('test/id').subscribe();

    http.expectOne(`${URL}/test%2Fid`).flush(details);
  });

  it('loads the actual application timeline', () => {
    const response = {
      applicationId: ID,
      currentStage: 'Applied',
      events: [],
    };

    service.getTimeline(ID).subscribe((result) => {
      expect(result).toEqual(response);
    });

    const req = http.expectOne(`${URL}/${ID}/timeline`);

    expect(req.request.method).toBe('GET');

    req.flush(response);
  });

  it('sends exact stage transition payload', () => {
    const body = {
      targetStage: 'UnderReview',
      reason: 'Verification review',
      rowVersion: ROW,
    };

    service.transitionStage(ID, body).subscribe();

    const req = http.expectOne(`${URL}/${ID}/stage-transitions`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);

    req.flush({
      applicationId: ID,
      previousStage: 'Applied',
      currentStage: 'UnderReview',
      rowVersion: NEXT_ROW,
    });
  });

  it('sends withdrawal reason and exact concurrency token', () => {
    const body = {
      reason: 'Synthetic verification withdrawal',
      rowVersion: ROW,
    };

    service.withdraw(ID, body).subscribe();

    const req = http.expectOne(`${URL}/${ID}/withdrawals`);

    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);

    req.flush({
      applicationId: ID,
      previousStage: 'Applied',
      currentStage: 'Withdrawn',
      rowVersion: NEXT_ROW,
    });
  });

  for (const granted of [true, false]) {
    it(`sends provider-specific AI consent: ${granted}`, () => {
      const body = {
        provider: 'Verification provider',
        processingPolicyId: POLICY,
        textVersion: 'verification-v1',
        granted,
        rowVersion: ROW,
      };

      service.updateAiConsent(ID, body).subscribe();

      const req = http.expectOne(`${URL}/${ID}/ai-consent`);

      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toEqual(body);

      req.flush({
        applicationId: ID,
        stage: 'Applied',
        rowVersion: NEXT_ROW,
        changed: true,
      });
    });
  }

  for (const status of [401, 403, 404]) {
    it(`preserves details access error ${status}`, () => {
      let actual = 0;

      service.getDetails(ID).subscribe({
        error: (error) => (actual = error.status),
      });

      http
        .expectOne(`${URL}/${ID}`)
        .flush({ code: 'access_error' }, { status, statusText: 'Access error' });

      expect(actual).toBe(status);
    });
  }

  it('does not retry a conflicting withdrawal', () => {
    let status = 0;

    service
      .withdraw(ID, {
        reason: 'Verification',
        rowVersion: ROW,
      })
      .subscribe({
        error: (error) => (status = error.status),
      });

    const url = `${URL}/${ID}/withdrawals`;

    http
      .expectOne(url)
      .flush({ code: 'concurrency_conflict' }, { status: 409, statusText: 'Conflict' });

    expect(status).toBe(409);
    http.expectNone(url);
  });

  it('does not retry an unavailable submission', () => {
    let status = 0;

    service.submit(submission).subscribe({
      error: (error) => (status = error.status),
    });

    http
      .expectOne(URL)
      .flush(
        { code: 'submission_not_enabled' },
        { status: 503, statusText: 'Service Unavailable' },
      );

    expect(status).toBe(503);
    http.expectNone(URL);
  });

  it('does not retry a failed AI consent mutation', () => {
    let status = 0;

    service
      .updateAiConsent(ID, {
        provider: 'Verification provider',
        processingPolicyId: POLICY,
        textVersion: 'verification-v1',
        granted: true,
        rowVersion: ROW,
      })
      .subscribe({
        error: (error) => (status = error.status),
      });

    const url = `${URL}/${ID}/ai-consent`;

    http
      .expectOne(url)
      .flush({ code: 'verification_error' }, { status: 500, statusText: 'Server Error' });

    expect(status).toBe(500);
    http.expectNone(url);
  });
});
