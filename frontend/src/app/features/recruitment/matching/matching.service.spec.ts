import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MatchingService, SkillCatalogueService } from './matching.service';
import { blank, ID, OTHER, published, result, RUN, summary } from './matching-test-data';

const MATCHES = `/api/v1/applications/${ID}/matches`;
const RESULT = `/api/v1/matches/${RUN}`;
const CATALOGUE = '/api/v1/skill-catalogue';

describe('Matching and catalogue API contracts', () => {
  let http: HttpTestingController;
  let matching: MatchingService;
  let catalogue: SkillCatalogueService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    matching = TestBed.inject(MatchingService);
    catalogue = TestBed.inject(SkillCatalogueService);
  });

  afterEach(() => http.verify());

  it('generates a match with a bodyless POST and a bare 201 result', async () => {
    const received = firstValueFrom(matching.generate(ID));
    const request = http.expectOne({ method: 'POST', url: MATCHES });
    expect(request.request.serializeBody()).toBeNull();
    request.flush(result, { status: 201, statusText: 'Created' });
    expect(await received).toEqual(result);
  });

  it('gets a bare descending history with details explicitly null', async () => {
    const received = firstValueFrom(matching.history(ID));
    const history = [{ ...summary, id: OTHER, version: 2 }, summary];
    http.expectOne({ method: 'GET', url: MATCHES }).flush(history);
    expect(await received).toEqual(history);
  });

  it('gets one bare result from the top-level route', async () => {
    const received = firstValueFrom(matching.result(RUN, ID));
    http.expectOne({ method: 'GET', url: RESULT }).flush(result);
    expect(await received).toEqual(result);
  });

  it('encodes application and match route IDs', () => {
    matching.history('app/test?').subscribe();
    http.expectOne('/api/v1/applications/app%2Ftest%3F/matches').flush([]);
    matching.result('run/test?', ID).subscribe({ error: () => undefined });
    http.expectOne('/api/v1/matches/run%2Ftest%3F').flush(result);
  });

  it('gets version zero as a bare catalogue response', async () => {
    const received = firstValueFrom(catalogue.current());
    http.expectOne({ method: 'GET', url: CATALOGUE }).flush(blank);
    expect(await received).toEqual(blank);
  });

  it('publishes the exact catalogue body and returns the bare catalogue', async () => {
    const body = {
      expectedVersion: 0,
      reviewReason: published.reviewReason,
      entries: published.entries,
    };
    const received = firstValueFrom(catalogue.publish(body));
    const request = http.expectOne({ method: 'PUT', url: CATALOGUE });
    expect(request.request.body).toEqual(body);
    request.flush(published);
    expect(await received).toEqual(published);
  });

  it.each([
    { ...result, applicationId: OTHER },
    { ...result, id: OTHER },
    { ...result, evidence: [{ ...result.evidence[0], reviewedSkillIndex: '0' }] },
    { ...result, scoreStatus: 'NotScored' },
    {
      ...result,
      experienceAssessment: { ...result.experienceAssessment, reviewFlags: [{ status: 'Other' }] },
    },
    { data: result },
  ])('rejects malformed or mismatched match detail', async (body) => {
    const received = expect(firstValueFrom(matching.result(RUN, ID))).rejects.toThrow(
      'Unexpected response',
    );
    http.expectOne(RESULT).flush(body);
    await received;
  });

  it.each([
    { body: [result] },
    { body: [summary, { ...summary, version: 2, id: OTHER }] },
    { body: { data: [summary] } },
  ])('rejects malformed match history', async ({ body }) => {
    const received = expect(firstValueFrom(matching.history(ID))).rejects.toThrow(
      'Unexpected response',
    );
    http.expectOne(MATCHES).flush(body);
    await received;
  });

  it.each([
    { ...blank, canPublish: 'false' },
    { ...published, entries: [{ canonicalName: 'SQL', synonyms: [42] }] },
    { data: published },
  ])('rejects a malformed catalogue', async (body) => {
    const received = expect(firstValueFrom(catalogue.current())).rejects.toThrow(
      'Unexpected response',
    );
    http.expectOne(CATALOGUE).flush(body);
    await received;
  });

  it.each([400, 401, 403, 404, 409, 503])(
    'preserves HTTP %i without retrying the POST',
    async (status) => {
      const received = expect(firstValueFrom(matching.generate(ID))).rejects.toMatchObject({
        status,
      });
      http.expectOne(MATCHES).flush({ code: 'test_error' }, { status, statusText: 'Error' });
      await received;
      http.expectNone(MATCHES);
    },
  );
});
