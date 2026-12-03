import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { isCvFieldEvidenceList, isCvStructuredValues } from './cv-extraction.models';
import type { CvExtractionResponse } from './cv-extraction.models';
import { CvExtractionService } from './cv-extraction.service';

const applicationId = 'application/test?';
const runId = 'run/test?';
const url = '/api/v1/applications/application%2Ftest%3F/extractions';
const resultUrl = '/api/v1/extractions/run%2Ftest%3F';
const time = '2026-12-02T12:00:00Z';
const queued: CvExtractionResponse = {
  id: runId,
  applicationId,
  documentId: 'document',
  version: 1,
  sourceSha256Hash: 'hash',
  parserVersion: 'nexahr-text-v2',
  status: 'Queued',
  result: null,
  evidence: null,
  failureCode: null,
  createdAtUtc: time,
  startedAtUtc: null,
  completedAtUtc: null,
};

describe('CvExtractionService', () => {
  let service: CvExtractionService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(CvExtractionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('queues without a body and returns the bare 202 response DTO', async () => {
    const result = firstValueFrom(service.queueExtraction(applicationId));
    const req = http.expectOne({ method: 'POST', url });
    expect(req.request.serializeBody()).toBeNull();
    req.flush(queued, { status: 202, statusText: 'Accepted', headers: { Location: resultUrl } });
    expect(await result).toEqual(queued);
  });

  it('lists runs as a bare array with null result and evidence', async () => {
    const body: CvExtractionResponse[] = [
      { ...queued, version: 2, status: 'ReadyForReview', startedAtUtc: time, completedAtUtc: time },
      queued,
    ];
    const result = firstValueFrom(service.listRuns(applicationId));
    const req = http.expectOne({ method: 'GET', url });
    expect(req.request.body).toBeNull();
    req.flush(body);
    expect(await result).toEqual(body);
  });

  it('gets the bare result at the top-level route and narrows structured payloads', async () => {
    const body: CvExtractionResponse = {
      ...queued,
      status: 'ReadyForReview',
      startedAtUtc: time,
      completedAtUtc: time,
      result: {
        schemaVersion: 1,
        fullName: null,
        email: null,
        phoneNumber: null,
        skills: ['TypeScript'],
        education: [],
        experience: [],
      },
      evidence: [{ field: 'skills', itemIndex: 0, pageNumber: 1, paragraphNumber: null }],
    };
    const result = firstValueFrom(service.getResult(runId));
    const req = http.expectOne({ method: 'GET', url: resultUrl });
    expect(req.request.body).toBeNull();
    req.flush(body);
    const response = await result;
    expect(response).toEqual(body);
    expect(isCvStructuredValues(response.result)).toBe(true);
    expect(isCvFieldEvidenceList(response.evidence)).toBe(true);
  });

  it('preserves unrecognized parser JSON and rejects it in the shape guards', async () => {
    const body = { ...queued, result: { schemaVersion: 2 }, evidence: [{ field: 'skills' }] };
    const result = firstValueFrom(service.getResult(runId));
    http.expectOne({ method: 'GET', url: resultUrl }).flush(body);
    const response = await result;
    expect(response).toEqual(body);
    expect(isCvStructuredValues(response.result)).toBe(false);
    expect(isCvFieldEvidenceList(response.evidence)).toBe(false);
    expect(isCvStructuredValues(null)).toBe(false);
    expect(isCvFieldEvidenceList(null)).toBe(false);
  });

  it.each([400, 401, 403, 404, 409, 503])(
    'propagates queue HTTP %i without a retry',
    async (status) => {
      const error = { code: 'test_error', message: 'Request failed.' };
      const result = firstValueFrom(service.queueExtraction(applicationId));
      const assertion = expect(result).rejects.toMatchObject({ status, error });
      http.expectOne({ method: 'POST', url }).flush(error, { status, statusText: 'Error' });
      http.expectNone(url);
      await assertion;
    },
  );
});
