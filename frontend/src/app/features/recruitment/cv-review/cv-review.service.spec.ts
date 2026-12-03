import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type {
  CvReviewConfirmationRequest,
  CvReviewConfirmationResponse,
  CvReviewDraftRequest,
  CvReviewDraftResponse,
  CvReviewHistoryResponse,
  CvReviewRevalidationRequest,
  CvReviewRevalidationResponse,
  CvReviewWorkspaceResponse,
} from './cv-review.models';
import { CvReviewService } from './cv-review.service';

const applicationId = 'application/test?';
const url = '/api/v1/applications/application%2Ftest%3F/cv-review';
const time = '2026-12-02T12:00:00Z';
const applicationVacancyRevisionId = 'submission-revision';
const reviewVacancyRevisionId = 'review-revision';
const applicationRowVersion = 'AAAAAAAAAAE=';
const rowVersion = 'AAAAAAAAAAI=';
const draft: CvReviewDraftRequest = {
  documentId: 'document',
  documentVersion: 2,
  vacancyRevisionId: reviewVacancyRevisionId,
  applicationRowVersion,
  expectedReviewVersionId: null,
  expectedReviewRowVersion: null,
  expectedExtractionRunId: null,
  expectedExtractionRowVersion: null,
  values: {
    schemaVersion: 1,
    fullName: null,
    email: null,
    phoneNumber: null,
    skills: ['TypeScript'],
    education: [
      {
        institution: null,
        qualification: 'Degree',
        fieldOfStudy: null,
        startYear: null,
        endYear: 2022,
        isOngoing: false,
      },
    ],
    experience: [
      {
        employer: 'Example',
        jobTitle: null,
        startYear: 2023,
        startMonth: null,
        endYear: null,
        endMonth: null,
        isCurrent: null,
        description: null,
      },
    ],
  },
  duplicateResolution: {
    emailResolution: null,
    phoneResolution: null,
    emailReason: null,
    phoneReason: null,
  },
};
const confirmation: CvReviewConfirmationRequest = {
  documentId: 'document',
  documentVersion: 2,
  vacancyRevisionId: reviewVacancyRevisionId,
  applicationRowVersion,
  expectedReviewVersionId: 'review',
  expectedReviewRowVersion: rowVersion,
  expectedExtractionRunId: null,
  expectedExtractionRowVersion: null,
};
const revalidation: CvReviewRevalidationRequest = {
  documentId: 'document',
  documentVersion: 2,
  currentVacancyRevisionId: reviewVacancyRevisionId,
  targetVacancyRevisionId: 'target-revision',
  applicationRowVersion,
  expectedReviewVersionId: 'review',
  expectedReviewRowVersion: rowVersion,
  expectedExtractionRunId: null,
  expectedExtractionRowVersion: null,
};
const duplicateFlags = {
  duplicateEmailFlag: false,
  duplicatePhoneFlag: false,
  source: 'CurrentReview',
} as const;
const review = {
  reviewVersionId: 'review',
  documentId: 'document',
  vacancyRevisionId: reviewVacancyRevisionId,
  extractionRunId: null,
  previousReviewVersionId: null,
  reviewerUserId: 'server-reviewer',
  version: 1,
  status: 'Draft',
  reviewedValues: draft.values,
  duplicateResolution: draft.duplicateResolution,
  changedFields: ['skills'],
  createdAtUtc: time,
  confirmedAtUtc: null,
  rowVersion,
} as const;
const serverFields = { reviewerUserId: 'client-reviewer', status: 'Confirmed', duplicateFlags };

describe('CvReviewService', () => {
  let service: CvReviewService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(CvReviewService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('gets the bare workspace with distinct revisions and nullable data', async () => {
    const body: CvReviewWorkspaceResponse = {
      applicationId,
      vacancyId: 'vacancy',
      applicationVacancyRevisionId,
      reviewVacancyRevisionId,
      jobTitle: 'Developer',
      stage: 'Applied',
      appliedAtUtc: time,
      applicationRowVersion,
      document: {
        documentId: 'document',
        version: 2,
        originalFileName: 'cv.pdf',
        contentType: 'application/pdf',
        sizeBytes: 1024,
        scanStatus: 'Clean',
        uploadedAtUtc: time,
        contentUrl: null,
        canAccessContent: false,
      },
      profileDefaults: {
        candidateUserId: 'candidate',
        fullName: null,
        email: null,
        phoneNumber: null,
        skills: null,
        education: null,
        source: 'CandidateProfile',
      },
      duplicateFlags,
      latestReview: review,
      latestExtraction: null,
    };
    const result = firstValueFrom(service.getWorkspace(applicationId));
    const req = http.expectOne({ method: 'GET', url });
    expect(req.request.body).toBeNull();
    req.flush(body);
    expect(await result).toEqual(body);
  });

  it('saves a draft with explicit null tokens and only writable fields', async () => {
    const body: CvReviewDraftResponse = {
      applicationId,
      documentId: 'document',
      vacancyRevisionId: reviewVacancyRevisionId,
      applicationRowVersion,
      review,
      duplicateFlags,
      hasMaterialChanges: true,
      confirmationInvalidated: false,
    };
    const result = firstValueFrom(
      service.saveDraft(applicationId, {
        ...draft,
        ...serverFields,
        values: { ...draft.values, ...serverFields },
        duplicateResolution: { ...draft.duplicateResolution, ...serverFields },
      }),
    );
    const req = http.expectOne({ method: 'PUT', url: `${url}/draft` });
    expect(req.request.serializeBody()).toBeTypeOf('string');
    expect(JSON.parse(req.request.serializeBody() as string)).toEqual(draft);
    req.flush(body);
    expect(await result).toEqual(body);
  });

  it('confirms the exact saved version with explicit extraction nulls', async () => {
    const body: CvReviewConfirmationResponse = {
      applicationId,
      documentId: 'document',
      vacancyRevisionId: reviewVacancyRevisionId,
      applicationRowVersion,
      stage: 'Applied',
      duplicateFlags,
      review: {
        ...review,
        reviewVersionId: 'new-review',
        previousReviewVersionId: 'review',
        version: 2,
        status: 'Confirmed',
        confirmedAtUtc: time,
        changedFields: [],
      },
    };
    const result = firstValueFrom(
      service.confirmReview(applicationId, { ...confirmation, ...serverFields }),
    );
    const req = http.expectOne({ method: 'POST', url: `${url}/confirmations` });
    expect(JSON.parse(req.request.serializeBody() as string)).toEqual(confirmation);
    req.flush(body);
    expect(await result).toEqual(body);
  });

  it.each([
    { page: 1, pageSize: 20 },
    { page: 2, pageSize: 5 },
  ])(
    'gets bare immutable history with page $page and page size $pageSize',
    async ({ page, pageSize }) => {
      const body: CvReviewHistoryResponse = {
        applicationId,
        documentId: 'document',
        applicationVacancyRevisionId,
        reviewVacancyRevisionId,
        applicationRowVersion,
        page,
        pageSize,
        totalCount: 6,
        totalPages: Math.ceil(6 / pageSize),
        latestReviewVersionId: 'review',
        latestReviewVersion: 6,
        latestReviewStatus: 'Draft',
        items: [review],
      };
      const query = page === 1 ? undefined : { page, pageSize };
      const result = firstValueFrom(service.getHistory(applicationId, query));
      const req = http.expectOne({
        method: 'GET',
        url: `${url}/history?page=${page}&pageSize=${pageSize}`,
      });
      expect(req.request.body).toBeNull();
      req.flush(body);
      expect(await result).toEqual(body);
    },
  );

  it('revalidates with exact current and target revision fields and nullable extraction tokens', async () => {
    const body: CvReviewRevalidationResponse = {
      applicationId,
      documentId: 'document',
      applicationVacancyRevisionId,
      previousReviewVacancyRevisionId: reviewVacancyRevisionId,
      reviewVacancyRevisionId: 'target-revision',
      applicationRowVersion,
      stage: 'Applied',
      duplicateFlags,
      confirmationInvalidated: true,
      requiresConfirmation: true,
      review: { ...review, vacancyRevisionId: 'target-revision' },
    };
    const result = firstValueFrom(
      service.revalidateReview(applicationId, { ...revalidation, ...serverFields }),
    );
    const req = http.expectOne({ method: 'POST', url: `${url}/revalidations` });
    expect(JSON.parse(req.request.serializeBody() as string)).toEqual(revalidation);
    req.flush(body);
    expect(await result).toEqual(body);
  });

  describe.each([
    {
      path: 'draft',
      method: 'PUT',
      send: (api: CvReviewService) => api.saveDraft(applicationId, draft),
    },
    {
      path: 'confirmations',
      method: 'POST',
      send: (api: CvReviewService) => api.confirmReview(applicationId, confirmation),
    },
    {
      path: 'revalidations',
      method: 'POST',
      send: (api: CvReviewService) => api.revalidateReview(applicationId, revalidation),
    },
  ])('$path errors', ({ path, method, send }) => {
    it.each([400, 401, 403, 404, 409, 503])(
      'propagates HTTP %i without a retry',
      async (status) => {
        const error = { code: 'test_error', message: 'Request failed.' };
        const result = firstValueFrom<unknown>(send(service));
        const assertion = expect(result).rejects.toMatchObject({ status, error });
        http
          .expectOne({ method, url: `${url}/${path}` })
          .flush(error, { status, statusText: 'Error' });
        http.expectNone(`${url}/${path}`);
        await assertion;
      },
    );
  });
});
