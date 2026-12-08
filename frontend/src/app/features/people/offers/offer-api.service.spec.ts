import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { OfferApiService } from './offer-api.service';
import {
  IssueOfferRequest,
  OfferDetailsResponse,
  OfferListItem,
  OfferListResponse,
  OfferOperationError,
  OfferResponseResult,
  OfferValidationProblem,
  ReissueOfferRequest,
  RespondToOfferRequest,
} from './offer.models';

describe('OfferApiService', () => {
  const root = '/api/v1/offers';
  const offerId = '11111111-1111-4111-8111-111111111111';
  const applicationId = '22222222-2222-4222-8222-222222222222';
  const vacancyId = '33333333-3333-4333-8333-333333333333';
  const offerVersionId = '44444444-4444-4444-8444-444444444444';
  const detailUrl = `${root}/${offerId}`;
  const issueUrl = `/api/v1/applications/${applicationId}/offers`;
  const applicationRowVersion = 'AAAAAAA+/Ao=';
  const offerRowVersion = 'AAAAAAA+/Bo=';
  const rowVersion = 'AAAAAAA+/Co=';
  const initial: IssueOfferRequest = {
    proposedJoiningDate: '2030-03-15', terms: 'Test terms', selectionReason: 'Test reason',
    responseDeadlineUtc: '2030-03-10T12:34:56.123Z', applicationRowVersion,
  };
  const item: OfferListItem = {
    offerId, applicationId, vacancyId, currentVersion: 3, position: 'Test engineer', employmentType: 'FullTime',
    proposedJoiningDate: '2030-03-15', status: 'AwaitingResponse',
    responseDeadlineUtc: '2030-03-10T12:34:56.123Z', issuedAtUtc: '2030-03-01T10:00:00Z',
    isResponseAllowed: true,
  };
  const owned: OfferDetailsResponse = {
    ...item, offerVersionId, vacancyRevisionId: '55555555-5555-4555-8555-555555555555',
    version: 3, terms: 'Test terms', statusChangedAtUtc: null, rowVersion, response: null,
    versions: [{ version: 3, status: item.status, issuedAtUtc: item.issuedAtUtc,
      responseDeadlineUtc: item.responseDeadlineUtc, statusChangedAtUtc: null }],
    history: [{
      sequence: 1, action: 'Issued', previousStatus: null, newStatus: item.status, createdAtUtc: item.issuedAtUtc,
      actorUserId: null, actorRole: null, reason: null,
    }],
    hrDetails: null,
  };
  const hr: OfferDetailsResponse = {
    ...owned, isResponseAllowed: false,
    hrDetails: {
      candidateUserId: '66666666-6666-4666-8666-666666666666', candidateName: 'Test Candidate',
      issuedByUserId: '77777777-7777-4777-8777-777777777777', selectionReason: 'Test reason',
      candidateInterestConfirmation: null, offerRowVersion, applicationRowVersion,
    },
  };
  let api: OfferApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(OfferApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lists with all filters and returns bare pagination data', async () => {
    const result = firstValueFrom(api.list({ applicationId, vacancyId, status: 'AwaitingResponse', page: 2, pageSize: 5 }));
    const request = http.expectOne({ method: 'GET', url: root +
      `?page=2&pageSize=5&applicationId=${applicationId}&vacancyId=${vacancyId}&status=AwaitingResponse` });
    const response: OfferListResponse = { items: [item], page: 2, pageSize: 5, totalCount: 6 };
    request.flush(response);
    expect(await result).toEqual(response);
  });

  it('defaults list pagination and omits absent or null filters', async () => {
    const result = firstValueFrom(api.list({ vacancyId: null, status: null }));
    const response: OfferListResponse = { items: [], page: 1, pageSize: 20, totalCount: 0 };
    http.expectOne({ method: 'GET', url: root + '?page=1&pageSize=20' }).flush(response);
    expect(await result).toEqual(response);
  });

  it('issues an initial offer with unchanged DateOnly, UTC deadline, and application token', async () => {
    const result = firstValueFrom(api.issue(applicationId, initial));
    const request = http.expectOne({ method: 'POST', url: issueUrl });
    expect(request.request.body).toEqual(initial);
    const response = { ...hr, version: 1, currentVersion: 1 };
    request.flush(response);
    expect(await result).toEqual(response);
  });

  it('reissues through the same path with the Colombo deadline date and both tokens', async () => {
    const reissue: ReissueOfferRequest = {
      proposedJoiningDate: '2030-03-15', terms: 'Revised test terms', selectionReason: 'Test reason',
      responseDeadlineDate: '2030-03-10', candidateInterestConfirmation: 'Test confirmation',
      applicationRowVersion, offerRowVersion,
    };
    const result = firstValueFrom(api.issue(applicationId, reissue));
    const request = http.expectOne({ method: 'POST', url: issueUrl });
    expect(request.request.body).toEqual(reissue);
    request.flush(hr);
    expect(await result).toEqual(hr);
  });

  it('retrieves an exact historical version with the nullable restricted fields intact', async () => {
    const result = firstValueFrom(api.getDetails(offerId, { version: 2 }));
    const historical: OfferDetailsResponse = { ...owned, version: 2, status: 'Expired', isResponseAllowed: false };
    http.expectOne({ method: 'GET', url: detailUrl + '?version=2' }).flush(historical);
    expect(await result).toEqual(historical);
  });

  it('omits version when requesting current details', async () => {
    const result = firstValueFrom(api.getDetails(offerId, { version: null }));
    http.expectOne({ method: 'GET', url: detailUrl }).flush(owned);
    expect(await result).toEqual(owned);
  });

  for (const [decision, status, applicationStage] of [
    ['Accept', 'Accepted', 'OfferAccepted'],
    ['Decline', 'Declined', 'OfferDeclined'],
  ] as const) {
    it(`sends ${decision} with acknowledged terms and the exact issued version token`, async () => {
      const body: RespondToOfferRequest = { version: 3, decision, acknowledgedTerms: true, rowVersion };
      const result = firstValueFrom(api.respond(offerId, body));
      const request = http.expectOne({ method: 'POST', url: detailUrl + '/responses' });
      expect(request.request.body).toEqual(body);
      const response: OfferResponseResult = {
        offerId, version: 3, status, applicationStage,
        response: {
          responseId: '88888888-8888-4888-8888-888888888888', version: 3, decision, acknowledgedTerms: true,
          acknowledgedAtUtc: '2030-03-02T10:00:00Z', respondedAtUtc: '2030-03-02T10:00:00Z',
        },
      };
      request.flush(response);
      expect(await result).toEqual(response);
    });
  }

  it('withdraws the exact version and preserves the version token and reason', async () => {
    const body = { version: 3, reason: 'Test withdrawal reason', rowVersion };
    const result = firstValueFrom(api.withdraw(offerId, body));
    const request = http.expectOne({ method: 'POST', url: detailUrl + '/withdrawals' });
    expect(request.request.body).toEqual(body);
    const response: OfferDetailsResponse = { ...hr, status: 'Withdrawn' };
    request.flush(response);
    expect(await result).toEqual(response);
  });

  it('downloads an exact version as UTF-8 text bytes and preserves attachment headers', async () => {
    const result = firstValueFrom(api.downloadDocument(offerId, { version: 2 }));
    const request = http.expectOne({ method: 'GET', url: detailUrl + '/document?version=2' });
    expect(request.request.responseType).toBe('blob');
    const contentType = 'text/plain; charset=utf-8';
    const disposition = 'attachment; filename=NexaHR-Offer-11111111111141118111111111111111-v2.txt';
    const blob = new Blob(['Test offer document'], { type: contentType });
    request.flush(blob, { headers: { 'Content-Type': contentType, 'Content-Disposition': disposition } });
    const response = await result;
    expect(response.body).toBe(blob);
    expect(response.headers.get('Content-Type')).toBe(contentType);
    expect(response.headers.get('Content-Disposition')).toBe(disposition);
  });

  it('omits version when downloading the current document', async () => {
    const result = firstValueFrom(api.downloadDocument(offerId));
    const blob = new Blob(['Test offer document'], { type: 'text/plain;charset=utf-8' });
    http.expectOne({ method: 'GET', url: detailUrl + '/document' }).flush(blob);
    expect((await result).body).toBe(blob);
  });

  for (const [status, statusText, code] of [
    [400, 'Bad Request', 'ValidationError'],
    [403, 'Forbidden', 'Forbidden'],
    [404, 'Not Found', 'NotFound'],
    [409, 'Conflict', 'Conflict'],
  ] as const) {
    it(`preserves HTTP ${status} and its bare error body without retrying the mutation`, async () => {
      const body: OfferOperationError = { code, message: 'Test error' };
      const result = firstValueFrom(api.withdraw(offerId, { version: 3, reason: 'Test reason', rowVersion }));
      const observed = expect(result).rejects.toMatchObject({ status, error: body });
      http.expectOne({ method: 'POST', url: detailUrl + '/withdrawals' }).flush(body, { status, statusText });
      await observed;
      http.expectNone(detailUrl + '/withdrawals');
    });
  }

  it('preserves ASP.NET model-binding validation details', async () => {
    const body: OfferValidationProblem = { status: 400, errors: { ProposedJoiningDate: ['Test validation error'] } };
    const result = firstValueFrom(api.issue(applicationId, initial));
    const observed = expect(result).rejects.toMatchObject({ status: 400, error: body });
    http.expectOne(issueUrl).flush(body, { status: 400, statusText: 'Bad Request' });
    await observed;
  });

  it('propagates a network failure without retrying issuance', async () => {
    const result = firstValueFrom(api.issue(applicationId, initial));
    const observed = expect(result).rejects.toBeInstanceOf(HttpErrorResponse);
    http.expectOne(issueUrl).error(new ProgressEvent('error'));
    await observed;
    await expect(result).rejects.toMatchObject({ status: 0 });
    http.expectNone(issueUrl);
  });
});
