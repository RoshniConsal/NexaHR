import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import type { CvExtractionResponse } from './cv-extraction.models';
import { EMPTY_DRAFT, EMPTY_EDUCATION, EMPTY_EXPERIENCE } from './cv-review-draft.validation';
import type {
  CvReviewConfirmationResponse,
  CvReviewDraftResponse,
  CvReviewHistoryResponse,
  CvReviewRevalidationResponse,
  CvReviewVersionResponse,
  CvReviewWorkspaceResponse,
} from './cv-review.models';
import { CvReviewWorkspace } from './cv-review-workspace';

const APPLICATION = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const DOCUMENT = '33333333-3333-4333-8333-333333333333';
const RUN = '44444444-4444-4444-8444-444444444444';
const OLD_RUN = '55555555-5555-4555-8555-555555555555';
const BASE = `/api/v1/applications/${APPLICATION}`;
const DRAFT = `${BASE}/cv-review/draft`;
const CONFIRM = `${BASE}/cv-review/confirmations`;
const REVALIDATE = `${BASE}/cv-review/revalidations`;
const REVISIONS = `/api/v1/vacancies/${OTHER}/revisions`;
const TARGET = '88888888-8888-4888-8888-888888888888';
const REJECTED_TARGET = '99999999-9999-4999-8999-999999999999';
const nextDate = '2026-12-02T12:03:00Z';

function reviewHistoryUrl(page: number): string {
  return `${BASE}/cv-review/history?page=${page}&pageSize=20`;
}
const HISTORY = `${BASE}/extractions`;
const WORKSPACE = `${BASE}/cv-review`;
const RESULT = `/api/v1/extractions/${RUN}`;
const date = '2026-12-02T12:00:00Z';
const SECOND_REVIEW = '66666666-6666-4666-8666-666666666666';
const FIRST_REVIEW = '77777777-7777-4777-8777-777777777777';
const APP_ROW = 'AAAAAAAAAAE=';
const REVIEW_ROW = 'AAAAAAAAAAI=';
const EXTRACTION_ROW = 'AAAAAAAAAAM=';
const UPDATED_APP_ROW = 'AAAAAAAAAAQ=';
const UPDATED_REVIEW_ROW = 'AAAAAAAAAAU=';

const workspace: CvReviewWorkspaceResponse = {
  applicationId: APPLICATION,
  vacancyId: OTHER,
  applicationVacancyRevisionId: APPLICATION,
  reviewVacancyRevisionId: OTHER,
  jobTitle: 'Design engineer',
  stage: 'UnderReview',
  appliedAtUtc: date,
  applicationRowVersion: 'AAAAAAAAAAE=',
  document: {
    documentId: DOCUMENT,
    version: 3,
    originalFileName: 'private-cv.pdf',
    contentType: 'application/pdf',
    sizeBytes: 100,
    scanStatus: 'Clean',
    uploadedAtUtc: date,
    canAccessContent: true,
    contentUrl: '/private/path-that-must-not-be-used',
  },
  profileDefaults: {
    candidateUserId: OTHER,
    fullName: 'Candidate Profile Name',
    email: null,
    phoneNumber: null,
    skills: 'Profile skill',
    education: null,
    source: 'CandidateProfile',
  },
  duplicateFlags: {
    duplicateEmailFlag: false,
    duplicatePhoneFlag: true,
    source: 'ApplicationSubmission',
  },
  latestExtraction: null,
  latestReview: null,
};

const queued: CvExtractionResponse = {
  id: RUN,
  applicationId: APPLICATION,
  documentId: DOCUMENT,
  version: 2,
  sourceSha256Hash: 'test-hash',
  parserVersion: 'nexahr-text-v2',
  status: 'Queued',
  result: null,
  evidence: null,
  failureCode: null,
  createdAtUtc: date,
  startedAtUtc: null,
  completedAtUtc: null,
};
const ready: CvExtractionResponse = {
  ...queued,
  status: 'ReadyForReview',
  startedAtUtc: date,
  completedAtUtc: date,
  result: {
    schemaVersion: 1,
    fullName: 'Extracted Name',
    email: null,
    phoneNumber: null,
    skills: ['Extracted skill'],
    education: [
      {
        institution: 'Institute',
        qualification: null,
        fieldOfStudy: null,
        startYear: null,
        endYear: 2020,
        isOngoing: false,
      },
    ],
    experience: [
      {
        employer: 'Employer',
        jobTitle: null,
        startYear: null,
        startMonth: null,
        endYear: null,
        endMonth: null,
        isCurrent: null,
        description: '<strong>Text</strong>',
      },
    ],
  },
  evidence: [
    { field: 'fullName', itemIndex: null, pageNumber: 2, paragraphNumber: null },
    { field: 'skills', itemIndex: 0, pageNumber: null, paragraphNumber: 3 },
  ],
};
const failed: CvExtractionResponse = {
  ...queued,
  status: 'Failed',
  startedAtUtc: date,
  completedAtUtc: date,
  failureCode: 'private/parser/diagnostic',
};

function withExtraction(run: CvExtractionResponse | null): CvReviewWorkspaceResponse {
  if (!run) return workspace;
  return {
    ...workspace,
    latestExtraction: {
      extractionRunId: run.id,
      rowVersion: EXTRACTION_ROW,
      documentId: run.documentId,
      version: run.version,
      parserVersion: run.parserVersion,
      status: run.status,
      createdAtUtc: run.createdAtUtc,
      startedAtUtc: run.startedAtUtc,
      completedAtUtc: run.completedAtUtc,
      failureCode: null,
      extractedValues: null,
      evidence: null,
    },
  };
}

const firstReview: CvReviewVersionResponse = {
  reviewVersionId: FIRST_REVIEW,
  documentId: DOCUMENT,
  vacancyRevisionId: OTHER,
  extractionRunId: null,
  previousReviewVersionId: null,
  reviewerUserId: OTHER,
  version: 1,
  status: 'Draft',
  reviewedValues: { ...EMPTY_DRAFT.values, fullName: 'Saved name' },
  duplicateResolution: EMPTY_DRAFT.duplicateResolution,
  changedFields: ['fullName'],
  createdAtUtc: date,
  confirmedAtUtc: null,
  rowVersion: REVIEW_ROW,
};

function draftResponse(review: CvReviewVersionResponse = firstReview): CvReviewDraftResponse {
  return {
    applicationId: APPLICATION,
    documentId: DOCUMENT,
    vacancyRevisionId: OTHER,
    applicationRowVersion: UPDATED_APP_ROW,
    review,
    duplicateFlags: { ...workspace.duplicateFlags, source: 'CurrentReview' },
    hasMaterialChanges: true,
    confirmationInvalidated: false,
  };
}

const flags = {
  duplicateEmailFlag: false,
  duplicatePhoneFlag: true,
  source: 'CurrentReview',
} as const;
const confirmableDraft: CvReviewVersionResponse = {
  ...firstReview,
  reviewedValues: { ...firstReview.reviewedValues, email: 'saved@example.test' },
  duplicateResolution: {
    emailResolution: 'NoDuplicate',
    emailReason: null,
    phoneResolution: 'Acknowledged',
    phoneReason: 'Verified with candidate',
  },
};
const confirmationWorkspace: CvReviewWorkspaceResponse = {
  ...workspace,
  latestReview: confirmableDraft,
  duplicateFlags: flags,
};
const confirmedReview: CvReviewVersionResponse = {
  ...confirmableDraft,
  reviewVersionId: SECOND_REVIEW,
  previousReviewVersionId: FIRST_REVIEW,
  version: 2,
  status: 'Confirmed',
  rowVersion: UPDATED_REVIEW_ROW,
  createdAtUtc: nextDate,
  confirmedAtUtc: nextDate,
  changedFields: [],
};
const confirmationResponse: CvReviewConfirmationResponse = {
  applicationId: APPLICATION,
  documentId: DOCUMENT,
  vacancyRevisionId: OTHER,
  applicationRowVersion: UPDATED_APP_ROW,
  stage: 'UnderReview',
  review: confirmedReview,
  duplicateFlags: flags,
};

function revision(id: string, revisionNumber: number, decision = 'Approved') {
  return {
    vacancyRevisionId: id,
    revision: revisionNumber,
    title: `Criteria ${revisionNumber}`,
    criteria: [{ criterionId: id, label: 'Technical experience', kind: 'Required', weight: 5 }],
    isSubmitted: true,
    submittedByUserId: OTHER,
    submittedAtUtc: date,
    decision: { vacancyRevisionId: id, decision, approverRole: 'CEO', atUtc: nextDate },
  };
}

function vacancyHistory(revisions = [revision(OTHER, 1), revision(TARGET, 2)]) {
  return { vacancyId: OTHER, totalRevisions: revisions.length, revisions };
}

function historyResponse(
  reviews: readonly CvReviewVersionResponse[],
  page = 1,
): CvReviewHistoryResponse {
  return {
    applicationId: APPLICATION,
    documentId: DOCUMENT,
    applicationVacancyRevisionId: APPLICATION,
    reviewVacancyRevisionId: OTHER,
    applicationRowVersion: APP_ROW,
    page,
    pageSize: 20,
    totalCount: reviews.length,
    totalPages: Math.ceil(reviews.length / 20),
    latestReviewVersionId: reviews[0]?.reviewVersionId ?? null,
    latestReviewVersion: reviews[0]?.version ?? null,
    latestReviewStatus: reviews[0]?.status ?? null,
    items: reviews.slice((page - 1) * 20, page * 20),
  };
}

function historyId(version: number): string {
  return `aa000000-0000-4000-8000-${String(version).padStart(12, '0')}`;
}

describe('CV review workspace', () => {
  const profile = signal<UserProfile | null>(null);
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let fixture: ComponentFixture<CvReviewWorkspace>;
  let component: CvReviewWorkspace;
  let http: HttpTestingController;

  beforeEach(() => {
    profile.set({
      userId: OTHER,
      fullName: 'Reviewer',
      email: 'hr@example.test',
      phoneNumber: null,
      role: 'HRManager',
      isActive: true,
      emailConfirmed: true,
    });
    params = new BehaviorSubject(convertToParamMap({ applicationId: APPLICATION }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        { provide: AuthService, useValue: { profile, isAuthenticated: () => profile() !== null } },
      ],
    });

    fixture = TestBed.createComponent(CvReviewWorkspace);
    component = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    vi.useFakeTimers();
  });

  afterEach(() => {
    http.verify();
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function render(): string {
    fixture.detectChanges();
    return fixture.nativeElement.textContent;
  }

  function load(
    runs: readonly CvExtractionResponse[] = [],
    item = withExtraction(
      runs.reduce<CvExtractionResponse | null>(
        (latest, run) => (!latest || latest.version < run.version ? run : latest),
        null,
      ),
    ),
  ): void {
    http.expectOne({ method: 'GET', url: WORKSPACE }).flush(item);
    http.expectOne({ method: 'GET', url: HISTORY }).flush([...runs]);
  }

  function setName(name: string): void {
    const draft = component.draft()!;
    component.editDraft({ ...draft, values: { ...draft.values, fullName: name } });
  }

  function saveRequest() {
    component.saveDraft();
    return http.expectOne({ method: 'PUT', url: DRAFT });
  }

  function button(text: string): HTMLButtonElement {
    render();
    const host: HTMLElement = fixture.nativeElement;
    return [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === text)!;
  }

  it('renders loading, source context, review and profile separately, with a secure preview handoff', () => {
    expect(render()).toContain('Loading CV review workspace');
    load([], {
      ...workspace,
      latestReview: {
        reviewVersionId: RUN,
        documentId: DOCUMENT,
        vacancyRevisionId: OTHER,
        extractionRunId: null,
        previousReviewVersionId: null,
        reviewerUserId: OTHER,
        version: 1,
        status: 'Confirmed',
        reviewedValues: {
          schemaVersion: 1,
          fullName: 'Reviewed Name',
          email: null,
          phoneNumber: null,
          skills: [],
          education: [],
          experience: [],
        },
        duplicateResolution: {
          emailResolution: null,
          emailReason: null,
          phoneResolution: null,
          phoneReason: null,
        },
        changedFields: [],
        createdAtUtc: date,
        confirmedAtUtc: date,
        rowVersion: 'AAAAAAAAAAE=',
      },
    });
    expect(render()).toContain('Design engineer');
    expect(render()).toContain('Under review');
    expect(render()).toContain('private-cv.pdf');
    expect(render()).toContain('Candidate Profile Name');
    expect(render()).toContain('Reviewed Name');
    expect(render()).toContain('Confirmed');
    expect(render()).toContain('Flagged');
    expect(render()).toContain('No extraction runs yet');
    expect(fixture.nativeElement.querySelector('a[href^="/private"]')).toBeNull();
    expect(component.canQueue()).toBe(true);
  });

  it.each([
    [401, 'session has expired'],
    [403, 'do not have access'],
    [404, 'is unavailable'],
    [409, 'has changed'],
    [503, 'temporarily unavailable'],
  ])('handles workspace HTTP %i with safe messaging', (status, message) => {
    http.expectOne(WORKSPACE).flush({ message: 'private data' }, { status, statusText: 'Error' });
    expect(render()).toContain(message);
    expect(render()).not.toContain('private data');
    expect(component.canQueue()).toBe(false);
  });

  it('offers manual review for a workspace network failure', () => {
    http.expectOne(WORKSPACE).error(new ProgressEvent('error'));
    expect(render()).toContain('server could not be reached');
    expect(render()).toContain('review it manually');
  });

  it.each([
    { ...workspace, applicationId: OTHER },
    { ...workspace, document: { ...workspace.document, documentId: 'invalid' } },
  ])('rejects mismatched workspace identity', (response) => {
    http.expectOne(WORKSPACE).flush(response);
    http.expectNone(HISTORY);
    expect(render()).toContain('could not be matched');
    expect(render()).not.toContain('Candidate Profile Name');
  });

  it('requires a clean CV and successfully checked history to queue', () => {
    http
      .expectOne(WORKSPACE)
      .flush({ ...workspace, document: { ...workspace.document, scanStatus: 'Pending' } });
    component.queueExtraction();
    http.expectOne({ method: 'GET', url: HISTORY }).flush([]);
    component.queueExtraction();
    http.expectNone({ method: 'POST', url: HISTORY });
    expect(render()).toContain('A clean submitted CV is required');
  });

  it.each([
    { ...queued, applicationId: OTHER },
    { ...queued, documentId: OTHER },
    { ...queued, id: 'invalid' },
  ])('rejects unrelated or invalid history entries', (run) => {
    load([run], workspace);
    expect(render()).toContain('could not be matched');
    expect(component.canQueue()).toBe(false);
    expect(component.runs()).toEqual([]);
  });

  it('requires refresh after history failure and offers manual review', () => {
    http.expectOne(WORKSPACE).flush(workspace);
    http.expectOne(HISTORY).flush(null, { status: 503, statusText: 'Unavailable' });
    expect(render()).toContain('Review the submitted CV manually');
    expect(component.canQueue()).toBe(false);
    component.refresh();
    load();
    expect(component.canQueue()).toBe(true);
  });

  it('queues only on explicit action, prevents duplicates, polls, and renders guarded values and evidence', () => {
    load();
    http.expectNone({ method: 'POST', url: HISTORY });
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const start = [...host.querySelectorAll('button')].find(
      (button) => button.textContent.trim() === 'Start extraction',
    );
    expect(start).toBeDefined();
    start?.click();
    component.queueExtraction();
    const post = http.expectOne({ method: 'POST', url: HISTORY });
    expect(post.request.body).toBeNull();
    post.flush(queued, { status: 202, statusText: 'Accepted' });
    expect(render()).toContain('Queued');
    expect(component.canQueue()).toBe(false);
    vi.advanceTimersByTime(3_000);
    http.expectOne(RESULT).flush({ ...queued, status: 'Processing', startedAtUtc: date });
    expect(render()).toContain('Processing');
    vi.advanceTimersByTime(3_000);
    http.expectOne(RESULT).flush(ready);
    http.expectOne(WORKSPACE).flush(withExtraction(ready));
    const page = render();
    for (const value of [
      'Ready for review',
      'Extracted Name',
      'Extracted skill',
      'Institute',
      'Employer',
      '<strong>Text</strong>',
      'Unknown',
      'Page 2',
      'Paragraph 3',
    ]) {
      expect(page).toContain(value);
    }
    expect(fixture.nativeElement.querySelector('strong')).toBeNull();
    expect(component.canQueue()).toBe(true);
    vi.advanceTimersByTime(90_000);
    http.expectNone(RESULT);
  });

  it.each([409, 503, 0])(
    'blocks repeat queueing after uncertain HTTP %i until refresh',
    (status) => {
      load();
      component.queueExtraction();
      const post = http.expectOne({ method: 'POST', url: HISTORY });
      if (status === 0) post.error(new ProgressEvent('error'));
      else post.flush({ message: 'private error' }, { status, statusText: 'Error' });
      component.queueExtraction();
      http.expectNone({ method: 'POST', url: HISTORY });
      expect(render()).toContain('Refresh before starting another extraction');
      component.refresh();
      load();
      expect(component.canQueue()).toBe(true);
    },
  );

  it('rejects an unrelated accepted run and requires refresh', () => {
    load();
    component.queueExtraction();
    http.expectOne({ method: 'POST', url: HISTORY }).flush({ ...queued, documentId: OTHER });
    expect(component.canQueue()).toBe(false);
    expect(render()).toContain('queue response could not be verified');
    vi.advanceTimersByTime(3_000);
    http.expectNone(RESULT);
  });

  it('resumes polling an active run and stops at the one-minute bound', () => {
    load([queued]);
    for (let check = 0; check < 19; check++) {
      vi.advanceTimersByTime(3_000);
      http.expectOne(RESULT).flush(queued);
    }
    vi.advanceTimersByTime(3_000);
    expect(component.polling()).toBe(false);
    expect(render()).toContain('Automatic status checks have stopped');
    expect(component.canQueue()).toBe(false);
    vi.advanceTimersByTime(60_000);
    http.expectNone(RESULT);
  });

  it('cancels an outstanding poll on refresh and resumes from fresh history', () => {
    load([queued]);
    vi.advanceTimersByTime(3_000);
    const pending = http.expectOne(RESULT);
    component.refresh();
    expect(pending.cancelled).toBe(true);
    load([queued]);
    vi.advanceTimersByTime(3_000);
    http.expectOne(RESULT).flush(ready);
    http.expectOne(WORKSPACE).flush(withExtraction(ready));
    expect(render()).toContain('Extracted Name');
  });

  it('keeps polling the latest run while a historical result is on screen', () => {
    const old = { ...failed, id: OLD_RUN, version: 1 };
    load([old, queued]);
    component.viewResult(OLD_RUN);
    http.expectOne(`/api/v1/extractions/${OLD_RUN}`).flush(old);
    vi.advanceTimersByTime(3_000);
    http.expectOne(RESULT).flush(ready);
    http.expectOne(WORKSPACE).flush(withExtraction(ready));
    expect(render()).toContain('Extraction failed');
    expect(render()).not.toContain('Extracted Name');
    component.viewResult(RUN);
    http.expectOne(RESULT).flush(ready);
    expect(render()).toContain('Extracted Name');
  });

  it('stops after failure and offers manual review without parser diagnostics', () => {
    load([queued]);
    vi.advanceTimersByTime(3_000);
    http.expectOne(RESULT).flush(failed);
    http.expectOne(WORKSPACE).flush(withExtraction(failed));
    expect(render()).toContain('Extraction failed');
    expect(render()).toContain('Review the submitted CV manually');
    expect(render()).not.toContain('private/parser/diagnostic');
    vi.advanceTimersByTime(9_000);
    http.expectNone(RESULT);
  });

  it.each([
    { ...ready, id: OLD_RUN },
    { ...ready, documentId: OTHER },
    { ...ready, applicationId: OTHER },
  ])('rejects a result with the wrong application, document or run', (result) => {
    load([ready]);
    http.expectOne(RESULT).flush(result);
    expect(render()).toContain('could not be matched');
    expect(render()).not.toContain('Extracted Name');
  });

  it('falls back to manual review for malformed structured values', () => {
    load([ready]);
    http
      .expectOne(RESULT)
      .flush({ ...ready, result: { schemaVersion: 2, fullName: 'Unchecked Name' } });
    expect(render()).toContain('Structured extraction values are unavailable');
    expect(render()).not.toContain('Unchecked Name');
    expect(render()).not.toContain('Page 2');
  });

  it('does not display malformed evidence alongside valid values', () => {
    load([ready]);
    http.expectOne(RESULT).flush({
      ...ready,
      evidence: [{ field: 'fullName', itemIndex: null, pageNumber: 9, paragraphNumber: 99 }],
    });
    expect(render()).toContain('Extracted Name');
    expect(render()).toContain('No source locations available');
    expect(render()).not.toContain('Page 9');
  });

  it('switches to a historical result and cancels an earlier selection', () => {
    const old = { ...failed, id: OLD_RUN, version: 1 };
    load([old, ready]);
    const latest = http.expectOne(RESULT);
    component.viewResult(OLD_RUN);
    expect(latest.cancelled).toBe(true);
    http.expectOne(`/api/v1/extractions/${OLD_RUN}`).flush(old);
    expect(render()).toContain('Extraction failed');
    expect(render()).not.toContain('Extracted Name');
  });

  it('cancels an in-flight queue on route reuse and loads only the new application', () => {
    load();
    component.queueExtraction();
    const post = http.expectOne({ method: 'POST', url: HISTORY });
    params.next(convertToParamMap({ applicationId: OTHER }));
    expect(post.cancelled).toBe(true);
    expect(component.workspace()).toBeNull();
    http
      .expectOne(`/api/v1/applications/${OTHER}/cv-review`)
      .flush({ ...workspace, applicationId: OTHER, jobTitle: 'Other job' });
    http.expectOne(`/api/v1/applications/${OTHER}/extractions`).flush([]);
    expect(render()).toContain('Other job');
    expect(render()).not.toContain('Design engineer');
  });

  it('cancels polling requests and clears private state when the session changes', () => {
    load([queued]);
    vi.advanceTimersByTime(3_000);
    const pending = http.expectOne(RESULT);
    profile.set({ ...profile()! });
    expect(component.hasSession()).toBe(false);
    fixture.detectChanges();
    TestBed.tick();
    expect(pending.cancelled).toBe(true);
    expect(component.workspace()).toBeNull();
    expect(component.runs()).toEqual([]);
    expect(render()).not.toContain('Candidate Profile Name');
    vi.advanceTimersByTime(60_000);
    http.expectNone(RESULT);
  });

  it('clears private state after an authorization failure on a result request', () => {
    load([ready]);
    http.expectOne(RESULT).flush(null, { status: 403, statusText: 'Forbidden' });
    expect(render()).toContain('do not have access');
    expect(render()).not.toContain('Candidate Profile Name');
    expect(component.workspace()).toBeNull();
  });

  it('cancels polling and in-flight requests when the component is destroyed', () => {
    load([queued]);
    vi.advanceTimersByTime(3_000);
    const pending = http.expectOne(RESULT);
    fixture.destroy();
    expect(pending.cancelled).toBe(true);
    vi.advanceTimersByTime(60_000);
    http.expectNone(RESULT);
  });
  it('initializes a blank manual editor and copies only explicitly requested profile contacts', () => {
    load();
    expect(component.draft()).toEqual(EMPTY_DRAFT);
    expect(render()).toContain('HR review draft');
    expect(component.draftDirty()).toBe(false);
    setName('Manual name');
    component.copyProfileToDraft();
    expect(component.draft()?.values).toEqual({ ...EMPTY_DRAFT.values, fullName: 'Manual name' });
    expect(button('Fill empty contact fields from profile').disabled).toBe(true);
  });

  it('copies profile name while leaving free-form profile skills and education untouched', () => {
    load();
    button('Fill empty contact fields from profile').click();
    expect(component.draft()?.values).toEqual({
      ...EMPTY_DRAFT.values,
      fullName: 'Candidate Profile Name',
    });
  });

  it('loads an existing draft and fills only empty fields from an explicitly selected valid extraction', () => {
    load([ready], { ...withExtraction(ready), latestReview: firstReview });
    http.expectOne(RESULT).flush(ready);
    expect(component.draft()?.values).toEqual(firstReview.reviewedValues);
    expect(component.draftDirty()).toBe(false);
    button('Fill empty fields from selected extraction').click();
    expect(component.draft()?.values).toMatchObject({
      fullName: 'Saved name',
      skills: ['Extracted skill'],
      education: [{ institution: 'Institute' }],
      experience: [{ employer: 'Employer' }],
    });
    expect(component.draft()?.duplicateResolution).toEqual(EMPTY_DRAFT.duplicateResolution);
    expect(component.draftDirty()).toBe(true);
  });

  it('disables extraction copy for an invalid payload', () => {
    load([ready]);
    http.expectOne(RESULT).flush({ ...ready, result: { schemaVersion: 2 } });
    expect(button('Fill empty fields from selected extraction').disabled).toBe(true);
    expect(component.draft()).toEqual(EMPTY_DRAFT);
  });

  it('adds, edits and removes collection records through accessible controls', () => {
    load();
    button('Add skill').click();
    button('Add education').click();
    button('Add experience').click();
    render();
    const host: HTMLElement = fixture.nativeElement;
    const input = [...host.querySelectorAll('label')]
      .find((label) => label.textContent?.trim() === 'Institution')!
      .querySelector('input')!;
    input.value = 'Entered institution';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(component.draft()?.values).toMatchObject({
      skills: [''],
      education: [{ ...EMPTY_EDUCATION, institution: 'Entered institution' }],
      experience: [EMPTY_EXPERIENCE],
    });
    render();
    host.querySelector<HTMLButtonElement>('[aria-label="Remove education 1"]')!.click();
    render();
    host.querySelector<HTMLButtonElement>('[aria-label="Remove experience 1"]')!.click();
    render();
    host.querySelector<HTMLButtonElement>('[aria-label="Remove skill 1"]')!.click();
    expect(component.draftDirty()).toBe(false);
  });

  it('shows inline validation and retains a server-rejected field for correction', () => {
    load();
    const draft = component.draft()!;
    component.editDraft({ ...draft, values: { ...draft.values, email: 'broken' } });
    component.saveDraft();
    http.expectNone(DRAFT);
    expect(render()).toContain('Enter a valid email address.');
    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('input[inputmode=email]')?.getAttribute('aria-invalid')).toBe('true');
    component.editDraft({ ...draft, values: { ...draft.values, email: 'person@example.test' } });
    saveRequest().flush(
      {
        errors: [
          { field: 'email', code: 'invalid_email', message: 'private-string' },
          { field: 'injected-secret' },
        ],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    expect(render()).toContain('The server rejected this value');
    expect(render()).not.toContain('private-string');
    expect(component.draft()?.values.email).toBe('person@example.test');
    expect(component.canSaveDraft()).toBe(true);
  });

  it('requires a reason for acknowledgement but permits an unresolved flagged draft', () => {
    load();
    const host: HTMLElement = fixture.nativeElement;
    render();
    const phone = [...host.querySelectorAll('label')]
      .find((label) => label.textContent?.includes('Phone resolution'))!
      .querySelector('select')!;
    phone.value = 'Acknowledged';
    phone.dispatchEvent(new Event('change', { bubbles: true }));
    component.saveDraft();
    http.expectNone(DRAFT);
    expect(render()).toContain('Explain why you are acknowledging this duplicate.');
    expect(render()).toContain('Flagged by the server');
    phone.value = '';
    phone.dispatchEvent(new Event('change', { bubbles: true }));
    expect(component.draft()?.duplicateResolution).toEqual(EMPTY_DRAFT.duplicateResolution);
    const req = saveRequest();
    expect(req.request.body.duplicateResolution).toEqual(EMPTY_DRAFT.duplicateResolution);
    req.flush(null, { status: 400, statusText: 'Bad Request' });
  });

  it('saves a first draft with exact nullable concurrency fields and reloads the workspace', () => {
    load();
    setName('Saved name');
    button('Save Draft').click();
    component.saveDraft();
    component.queueExtraction();
    const req = http.expectOne({ method: 'PUT', url: DRAFT });
    expect(JSON.parse(req.request.serializeBody() as string)).toEqual({
      documentId: DOCUMENT,
      documentVersion: 3,
      vacancyRevisionId: OTHER,
      applicationRowVersion: APP_ROW,
      expectedReviewVersionId: null,
      expectedReviewRowVersion: null,
      expectedExtractionRunId: null,
      expectedExtractionRowVersion: null,
      values: firstReview.reviewedValues,
      duplicateResolution: EMPTY_DRAFT.duplicateResolution,
    });
    http.expectNone({ method: 'POST', url: HISTORY });
    expect(render()).toContain('Saving draft');
    req.flush(draftResponse());
    expect(component.canSaveDraft()).toBe(false);
    load([], { ...workspace, latestReview: firstReview, applicationRowVersion: UPDATED_APP_ROW });
    expect(render()).toContain('Draft saved.');
    expect(component.draftDirty()).toBe(false);
  });

  it('saves a subsequent version with the current review, application and failed extraction tokens', () => {
    load([failed], { ...withExtraction(failed), latestReview: firstReview });
    http.expectOne(RESULT).flush(failed);
    setName('Updated name');
    const req = saveRequest();
    expect(req.request.body).toMatchObject({
      expectedReviewVersionId: FIRST_REVIEW,
      expectedReviewRowVersion: REVIEW_ROW,
      expectedExtractionRunId: RUN,
      expectedExtractionRowVersion: EXTRACTION_ROW,
      applicationRowVersion: APP_ROW,
      values: { fullName: 'Updated name' },
    });
    const review: CvReviewVersionResponse = {
      ...firstReview,
      reviewVersionId: SECOND_REVIEW,
      previousReviewVersionId: FIRST_REVIEW,
      extractionRunId: RUN,
      rowVersion: UPDATED_REVIEW_ROW,
      version: 2,
      reviewedValues: { ...firstReview.reviewedValues, fullName: 'Updated name' },
    };
    req.flush(draftResponse(review));
    load([failed], {
      ...withExtraction(failed),
      latestReview: review,
      applicationRowVersion: UPDATED_APP_ROW,
    });
    http.expectOne(RESULT).flush(failed);
    expect(component.draft()?.values.fullName).toBe('Updated name');
    expect(component.draftDirty()).toBe(false);
  });

  it.each(['Shortlisted', 'Withdrawn'])('blocks saving at the %s stage', (stage) => {
    load([], { ...workspace, stage });
    setName('Manual name');
    component.saveDraft();
    http.expectNone(DRAFT);
    expect(render()).toContain('Drafts can be saved during Applied or Under review');
  });

  it('keeps manual saving available after history loading fails with authoritative workspace data', () => {
    http.expectOne(WORKSPACE).flush(workspace);
    http.expectOne(HISTORY).flush(null, { status: 503, statusText: 'Unavailable' });
    expect(component.canSaveDraft()).toBe(true);
  });

  it('blocks saving while extraction is active and preserves edits while refreshing terminal tokens', () => {
    load([queued]);
    setName('Unsaved while polling');
    component.saveDraft();
    http.expectNone(DRAFT);
    vi.advanceTimersByTime(3_000);
    http.expectOne(RESULT).flush(failed);
    expect(component.draft()?.values.fullName).toBe('Unsaved while polling');
    expect(component.canSaveDraft()).toBe(false);
    const freshRow = 'AAAAAAAAAAY=';
    http.expectOne(WORKSPACE).flush({
      ...withExtraction(failed),
      latestExtraction: { ...withExtraction(failed).latestExtraction!, rowVersion: freshRow },
    });
    expect(component.draft()?.values.fullName).toBe('Unsaved while polling');
    const req = saveRequest();
    expect(req.request.body.expectedExtractionRowVersion).toBe(freshRow);
    req.flush(null, { status: 400, statusText: 'Bad Request' });
  });

  it.each([
    { ...draftResponse(), applicationId: OTHER },
    { ...draftResponse(), applicationRowVersion: APP_ROW },
    draftResponse({ ...firstReview, status: 'Confirmed' }),
    draftResponse({ ...firstReview, rowVersion: 'invalid' }),
    draftResponse({ ...firstReview, extractionRunId: RUN }),
    draftResponse({ ...firstReview, reviewerUserId: RUN }),
    draftResponse({ ...firstReview, reviewedValues: EMPTY_DRAFT.values }),
  ])('blocks further saves after an invalid or stale response', (response) => {
    load();
    setName('Saved name');
    saveRequest().flush(response);
    http.expectNone(WORKSPACE);
    expect(render()).toContain('The server response could not be verified');
    expect(component.draftDirty()).toBe(true);
    expect(component.canSaveDraft()).toBe(false);
    component.saveDraft();
    http.expectNone(DRAFT);
  });

  it('keeps edits on conflict and requires an explicit reconciliation for a newer review', () => {
    load();
    setName('Local edits');
    saveRequest().flush({ code: 'cv_review_conflict' }, { status: 409, statusText: 'Conflict' });
    expect(component.draft()?.values.fullName).toBe('Local edits');
    expect(component.canSaveDraft()).toBe(false);
    component.refresh();
    load([], { ...workspace, latestReview: firstReview, applicationRowVersion: UPDATED_APP_ROW });
    expect(render()).toContain('Compare the latest HR-reviewed values');
    expect(component.draft()?.values.fullName).toBe('Local edits');
    expect(component.canSaveDraft()).toBe(false);
    button('Load latest review and discard my edits').click();
    expect(component.draft()?.values.fullName).toBe('Saved name');
    expect(component.draftDirty()).toBe(false);
    expect(component.canSaveDraft()).toBe(true);
  });

  it.each([503, 0])(
    'retains edits and requires fresh tokens after an uncertain HTTP %i outcome',
    (status) => {
      load();
      setName('Local edits');
      const req = saveRequest();
      if (!status) req.error(new ProgressEvent('error'));
      else req.flush(null, { status, statusText: 'Unavailable' });
      expect(render()).toContain('Refresh before saving again');
      component.saveDraft();
      http.expectNone(DRAFT);
      component.refresh();
      load([], { ...workspace, applicationRowVersion: UPDATED_APP_ROW });
      expect(component.draft()?.values.fullName).toBe('Local edits');
      const retried = saveRequest();
      expect(retried.request.body.applicationRowVersion).toBe(UPDATED_APP_ROW);
      retried.flush(null, { status: 400, statusText: 'Bad Request' });
    },
  );

  it('requires a fresh read if the post-save workspace has a stale review version', () => {
    load();
    setName('Saved name');
    saveRequest().flush(draftResponse());
    http.expectOne(WORKSPACE).flush(workspace);
    http.expectNone(HISTORY);
    expect(render()).toContain('The saved draft has not appeared in the workspace yet');
    expect(component.canSaveDraft()).toBe(false);
    component.refresh();
    load([], { ...workspace, latestReview: firstReview, applicationRowVersion: UPDATED_APP_ROW });
    expect(component.canSaveDraft()).toBe(true);
  });

  it('allows a confirmed review to be superseded only after a material change', () => {
    const confirmed = { ...firstReview, status: 'Confirmed' as const, confirmedAtUtc: date };
    load([], { ...workspace, latestReview: confirmed });
    expect(component.canSaveDraft()).toBe(false);
    setName('Changed name');
    const req = saveRequest();
    expect(req.request.body.expectedReviewVersionId).toBe(FIRST_REVIEW);
    req.flush({
      ...draftResponse({
        ...firstReview,
        reviewVersionId: SECOND_REVIEW,
        previousReviewVersionId: FIRST_REVIEW,
        rowVersion: UPDATED_REVIEW_ROW,
        version: 2,
        reviewedValues: { ...firstReview.reviewedValues, fullName: 'Changed name' },
      }),
      confirmationInvalidated: true,
    });
    const refreshed = http.expectOne(WORKSPACE);
    refreshed.flush(null, { status: 503, statusText: 'Unavailable' });
    expect(render()).toContain('The previous confirmation is no longer current');
  });

  it('protects dirty edits and a pending save from navigation or browser refresh', () => {
    load();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    try {
      expect(component.canLeave()).toBe(true);
      setName('Unsaved name');
      expect(component.canLeave()).toBe(false);
      expect(confirm).toHaveBeenCalledOnce();
      const unload = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(unload);
      expect(unload.defaultPrevented).toBe(true);
      const req = saveRequest();
      expect(component.canLeave()).toBe(false);
      expect(confirm).toHaveBeenCalledOnce();
      req.flush(null, { status: 400, statusText: 'Bad Request' });
    } finally {
      confirm.mockRestore();
    }
  });

  it('cancels saving and clears the editor when the HR session changes', () => {
    load();
    setName('Private unsaved text');
    const req = saveRequest();
    profile.set(null);
    fixture.detectChanges();
    TestBed.tick();
    expect(req.cancelled).toBe(true);
    expect(component.draft()).toBeNull();
    expect(component.canLeave()).toBe(true);
    expect(render()).not.toContain('Private unsaved text');
  });

  it('cancels an in-flight draft on application change and never reuses its fields', () => {
    load();
    setName('Private unsaved text');
    const req = saveRequest();
    params.next(convertToParamMap({ applicationId: OTHER }));
    expect(req.cancelled).toBe(true);
    http
      .expectOne(`/api/v1/applications/${OTHER}/cv-review`)
      .flush({ ...workspace, applicationId: OTHER });
    http.expectOne(`/api/v1/applications/${OTHER}/extractions`).flush([]);
    expect(component.draft()).toEqual(EMPTY_DRAFT);
  });
  it('preserves new edits made while the verified save is refreshing the workspace', () => {
    load();
    setName('Saved name');
    saveRequest().flush(draftResponse());
    setName('Edited after save');
    load([], { ...workspace, latestReview: firstReview, applicationRowVersion: UPDATED_APP_ROW });
    expect(component.draft()?.values.fullName).toBe('Edited after save');
    expect(component.draftDirty()).toBe(true);
    expect(component.reconcileDraft()).toBe(false);
    expect(component.canSaveDraft()).toBe(true);
  });

  it('clears private form data after an authorization failure on the draft save', () => {
    load();
    setName('Private unsaved text');
    saveRequest().flush(null, { status: 403, statusText: 'Forbidden' });
    expect(component.draft()).toBeNull();
    expect(render()).toContain('You do not have access');
    expect(render()).not.toContain('Private unsaved text');
    expect(component.canLeave()).toBe(true);
  });

  it('cancels a timed-out draft save and requires an explicit refresh', () => {
    load();
    setName('Local edits');
    const pending = saveRequest();
    vi.advanceTimersByTime(15_000);
    expect(pending.cancelled).toBe(true);
    expect(component.draft()?.values.fullName).toBe('Local edits');
    expect(render()).toContain('Refresh before saving again');
    http.expectNone(DRAFT);
    http.expectNone(WORKSPACE);
  });
  it.each([
    [workspace, 'Save a CV review draft before confirming'],
    [{ ...confirmationWorkspace, latestReview: firstReview }, 'reviewed full name and email'],
    [
      {
        ...confirmationWorkspace,
        latestReview: {
          ...confirmableDraft,
          reviewedValues: { ...confirmableDraft.reviewedValues, fullName: null },
        },
      },
      'reviewed full name and email',
    ],
    [
      {
        ...confirmationWorkspace,
        latestReview: { ...confirmableDraft, duplicateResolution: EMPTY_DRAFT.duplicateResolution },
      },
      'Resolve the current email and phone duplicate flags',
    ],
    [
      {
        ...confirmationWorkspace,
        latestReview: {
          ...confirmableDraft,
          duplicateResolution: { ...confirmableDraft.duplicateResolution, phoneReason: null },
        },
      },
      'Correct and save the reviewed fields',
    ],
    [
      { ...confirmationWorkspace, latestReview: confirmedReview },
      'latest review is already confirmed',
    ],
    [{ ...confirmationWorkspace, stage: 'Shortlisted' }, 'Applied or Under review'],
  ] as const)('blocks ineligible confirmation and explains what is needed', (item, reason) => {
    load([], item);
    component.confirmSavedReview();
    expect(button('Confirm saved CV review').disabled).toBe(true);
    expect(render()).toContain(reason);
    http.expectNone(CONFIRM);
  });

  it('blocks confirmation and revalidation while the editor is dirty', () => {
    load([], confirmationWorkspace);
    setName('Unsaved update');
    component.confirmSavedReview();
    component.findApprovedRevisions();
    expect(button('Confirm saved CV review').disabled).toBe(true);
    expect(button('Find approved criteria').disabled).toBe(true);
    expect(render()).toContain('Save your changes before taking action');
    http.expectNone(CONFIRM);
    http.expectNone(REVISIONS);
    expect(component.draft()?.values.fullName).toBe('Unsaved update');
  });

  it('blocks confirmation against a newly finished extraction until a matching draft is saved', () => {
    load([failed], {
      ...withExtraction(failed),
      ...confirmationWorkspace,
      latestExtraction: withExtraction(failed).latestExtraction,
    });
    http.expectOne(RESULT).flush(failed);
    expect(render()).toContain('Save a new draft that uses the current extraction');
    expect(button('Confirm saved CV review').disabled).toBe(true);
    expect(button('Find approved criteria').disabled).toBe(true);
    http.expectNone(CONFIRM);
  });

  it('blocks review decisions while extraction is active', () => {
    load([queued], {
      ...confirmationWorkspace,
      latestExtraction: withExtraction(queued).latestExtraction,
    });
    expect(render()).toContain('Wait for the current extraction to finish');
    expect(button('Confirm saved CV review').disabled).toBe(true);
    expect(button('Find approved criteria').disabled).toBe(true);
    component.confirmSavedReview();
    http.expectNone(CONFIRM);
  });

  it('requires explicit confirmation and saves the exact persisted version with nullable extraction tokens', () => {
    const dialog = vi.spyOn(window, 'confirm').mockReturnValue(false);
    load([], confirmationWorkspace);
    button('Load review history').click();
    http.expectOne(reviewHistoryUrl(1)).flush(historyResponse([confirmableDraft]));
    button('Confirm saved CV review').click();
    http.expectNone(CONFIRM);
    dialog.mockReturnValue(true);
    button('Confirm saved CV review').click();
    component.confirmSavedReview();
    component.saveDraft();
    component.queueExtraction();
    component.findApprovedRevisions();
    expect(component.canLeave()).toBe(false);
    expect(render()).toContain('Confirming…');
    const request = http.expectOne({ method: 'POST', url: CONFIRM });
    expect(request.request.body).toEqual({
      documentId: DOCUMENT,
      documentVersion: 3,
      vacancyRevisionId: OTHER,
      applicationRowVersion: APP_ROW,
      expectedReviewVersionId: FIRST_REVIEW,
      expectedReviewRowVersion: REVIEW_ROW,
      expectedExtractionRunId: null,
      expectedExtractionRowVersion: null,
    });
    http.expectNone(DRAFT);
    http.expectNone(REVISIONS);
    http.expectNone({ method: 'POST', url: HISTORY });
    request.flush(confirmationResponse);
    load([], {
      ...confirmationWorkspace,
      latestReview: confirmedReview,
      applicationRowVersion: UPDATED_APP_ROW,
    });
    http.expectOne(reviewHistoryUrl(1)).flush(historyResponse([confirmedReview, confirmableDraft]));
    expect(render()).toContain('Review version 2 confirmed.');
    expect(render()).toContain('Latest review version 2 · Confirmed');
    expect(component.workspace()?.stage).toBe('UnderReview');
    http.expectNone(`${BASE}/stage-transitions`);
  });

  it('uses the current extraction row version for confirmation after terminal failure', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    load([failed], {
      ...confirmationWorkspace,
      latestReview: { ...confirmableDraft, extractionRunId: RUN },
      latestExtraction: withExtraction(failed).latestExtraction,
    });
    http.expectOne(RESULT).flush(failed);
    component.confirmSavedReview();
    const request = http.expectOne(CONFIRM);
    expect(request.request.body).toMatchObject({
      expectedReviewVersionId: FIRST_REVIEW,
      expectedReviewRowVersion: REVIEW_ROW,
      expectedExtractionRunId: RUN,
      expectedExtractionRowVersion: EXTRACTION_ROW,
    });
    request.flush(null, { status: 409, statusText: 'Conflict' });
    expect(render()).toContain('Refresh the workspace before trying again');
    expect(button('Confirm saved CV review').disabled).toBe(true);
  });

  it.each([
    { ...confirmationResponse, applicationId: OTHER },
    { ...confirmationResponse, stage: 'Shortlisted' },
    { ...confirmationResponse, applicationRowVersion: APP_ROW },
    { ...confirmationResponse, review: { ...confirmedReview, rowVersion: REVIEW_ROW } },
    {
      ...confirmationResponse,
      review: { ...confirmedReview, status: 'Draft', confirmedAtUtc: null },
    },
    { ...confirmationResponse, review: { ...confirmedReview, previousReviewVersionId: OLD_RUN } },
  ])(
    'rejects an inconsistent confirmation response and requires an explicit refresh',
    (response) => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      load([], confirmationWorkspace);
      component.confirmSavedReview();
      http.expectOne(CONFIRM).flush(response);
      expect(render()).toContain('The review response could not be verified');
      expect(component.workspace()?.latestReview?.status).toBe('Draft');
      http.expectNone(WORKSPACE);
      component.confirmSavedReview();
      http.expectNone(CONFIRM);
    },
  );

  it.each([400, 409, 503, 0])(
    'blocks a second confirmation after HTTP %i until refresh',
    (status) => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      load([], confirmationWorkspace);
      component.confirmSavedReview();
      const request = http.expectOne(CONFIRM);
      if (status === 0) request.error(new ProgressEvent('error'));
      else request.flush({ message: 'Private error text' }, { status, statusText: 'Error' });
      expect(render()).toContain('Refresh the workspace before trying again');
      expect(render()).not.toContain('Private error text');
      component.confirmSavedReview();
      http.expectNone(CONFIRM);
      component.refresh();
      load([], confirmationWorkspace);
      expect(button('Confirm saved CV review').disabled).toBe(false);
    },
  );

  it('reads actual review pages and inspects a historical version without editing the draft', () => {
    const records = Array.from({ length: 21 }, (_, index) => {
      const version = 21 - index;
      return {
        ...confirmableDraft,
        reviewVersionId: historyId(version),
        version,
        previousReviewVersionId: version === 1 ? null : historyId(version - 1),
        vacancyRevisionId: version === 1 ? APPLICATION : OTHER,
        extractionRunId: version === 1 ? OLD_RUN : null,
        reviewedValues: {
          ...confirmableDraft.reviewedValues,
          fullName: `Historical name ${version}`,
        },
      };
    });
    load([], { ...confirmationWorkspace, latestReview: records[0] });
    setName('Unsaved name');
    button('Load review history').click();
    expect(render()).toContain('Loading review history');
    http.expectOne({ method: 'GET', url: reviewHistoryUrl(1) }).flush(historyResponse(records));
    expect(render()).toContain('Page 1 of 2');
    button('Next page').click();
    http.expectOne({ method: 'GET', url: reviewHistoryUrl(2) }).flush(historyResponse(records, 2));
    expect(render()).toContain('Page 2 of 2');
    button('Inspect').click();
    const view = render();
    for (const value of [
      'Historical name 1',
      'Reviewer user ID',
      OTHER,
      APPLICATION,
      OLD_RUN,
      'Changed fields',
      'fullName',
      'Verified with candidate',
    ]) {
      expect(view).toContain(value);
    }
    expect(component.draft()?.values.fullName).toBe('Unsaved name');
    button('Previous page').click();
    http.expectOne(reviewHistoryUrl(1)).flush(historyResponse(records));
    expect(component.inspectedReview()).toBeNull();
  });

  it('shows a safe history error, retries the requested page and renders the empty state', () => {
    load();
    button('Load review history').click();
    http
      .expectOne(reviewHistoryUrl(1))
      .flush(
        { message: 'Private history diagnostics' },
        { status: 503, statusText: 'Unavailable' },
      );
    expect(render()).toContain('temporarily unavailable');
    expect(render()).not.toContain('Private history diagnostics');
    button('Retry review history').click();
    http.expectOne(reviewHistoryUrl(1)).flush(historyResponse([]));
    expect(render()).toContain('No saved review versions yet');
  });

  it.each([
    { ...historyResponse([confirmableDraft]), applicationId: OTHER },
    { ...historyResponse([confirmableDraft]), documentId: OTHER },
    { ...historyResponse([confirmableDraft]), page: 2 },
    historyResponse([{ ...confirmableDraft, changedFields: ['unrecognized'] }]),
  ])('rejects history with mismatched metadata or unverifiable records', (response) => {
    load([], confirmationWorkspace);
    component.loadReviewHistory(1);
    http.expectOne(reviewHistoryUrl(1)).flush(response);
    expect(render()).toContain('The review history could not be verified');
    expect(component.reviewHistory()).toBeNull();
  });

  it('filters authoritative approved targets for the same vacancy and supports explicit selection', () => {
    load([], confirmationWorkspace);
    button('Find approved criteria').click();
    const tooEarly = revision(REJECTED_TARGET, 4);
    http.expectOne({ method: 'GET', url: REVISIONS }).flush(
      vacancyHistory([
        revision(OTHER, 1),
        revision(TARGET, 2),
        revision(APPLICATION, 3),
        {
          ...tooEarly,
          decision: { ...tooEarly.decision, atUtc: '2026-12-01T12:00:00Z' },
        },
        revision(DOCUMENT, 5, 'Rejected'),
        { ...revision(OLD_RUN, 6), isSubmitted: false },
        {
          ...revision(RUN, 7),
          decision: { ...revision(RUN, 7).decision, approverRole: 'HRManager' },
        },
      ]),
    );
    expect(component.approvedRevisions()?.map((item) => item.vacancyRevisionId)).toEqual([
      TARGET,
      APPLICATION,
    ]);
    expect(component.selectedRevision()).toBeNull();
    component.selectApprovedRevision(REJECTED_TARGET);
    expect(component.selectedRevision()).toBeNull();
    render();
    const select = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
      'app-cv-review-workflow-panel select',
    )!;
    select.value = TARGET;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(render()).toContain('Target criteria ID ' + TARGET);
    expect(render()).toContain('Technical experience');
    http.expectNone(REVALIDATE);
  });

  it('shows no eligible target when all independently reported revisions are current or ineligible', () => {
    load([], confirmationWorkspace);
    component.findApprovedRevisions();
    http
      .expectOne(REVISIONS)
      .flush(vacancyHistory([revision(OTHER, 1), revision(TARGET, 2, 'Rejected')]));
    expect(render()).toContain('No other approved criteria revision is available');
    component.selectApprovedRevision(TARGET);
    component.revalidateSavedReview();
    http.expectNone(REVALIDATE);
  });

  it('rejects a revision response for another vacancy', () => {
    load([], confirmationWorkspace);
    component.findApprovedRevisions();
    http.expectOne(REVISIONS).flush({ ...vacancyHistory(), vacancyId: APPLICATION });
    expect(render()).toContain('Approved criteria could not be verified for this vacancy');
    expect(component.approvedRevisions()).toBeNull();
  });

  it('blocks target lookup until a review exists and the application stage permits revalidation', () => {
    load();
    component.findApprovedRevisions();
    expect(button('Find approved criteria').disabled).toBe(true);
    component.refresh();
    load([], { ...confirmationWorkspace, stage: 'Hired' });
    component.findApprovedRevisions();
    expect(button('Find approved criteria').disabled).toBe(true);
    http.expectNone(REVISIONS);
  });

  it('revalidates a confirmed review only after explicit approval and refreshes the new unconfirmed draft', () => {
    const dialog = vi.spyOn(window, 'confirm').mockReturnValue(false);
    load([], { ...confirmationWorkspace, latestReview: confirmedReview });
    component.findApprovedRevisions();
    http.expectOne(REVISIONS).flush(vacancyHistory());
    component.selectApprovedRevision(TARGET);
    button('Start revalidation').click();
    http.expectNone(REVALIDATE);
    dialog.mockReturnValue(true);
    button('Start revalidation').click();
    component.revalidateSavedReview();
    component.confirmSavedReview();
    const request = http.expectOne({ method: 'POST', url: REVALIDATE });
    expect(request.request.body).toEqual({
      documentId: DOCUMENT,
      documentVersion: 3,
      currentVacancyRevisionId: OTHER,
      targetVacancyRevisionId: TARGET,
      applicationRowVersion: APP_ROW,
      expectedReviewVersionId: SECOND_REVIEW,
      expectedReviewRowVersion: UPDATED_REVIEW_ROW,
      expectedExtractionRunId: null,
      expectedExtractionRowVersion: null,
    });
    const review: CvReviewVersionResponse = {
      ...confirmedReview,
      reviewVersionId: OLD_RUN,
      previousReviewVersionId: SECOND_REVIEW,
      vacancyRevisionId: TARGET,
      version: 3,
      status: 'Draft',
      rowVersion: 'AAAAAAAAAAY=',
      confirmedAtUtc: null,
      changedFields: ['duplicateResolution.email', 'duplicateResolution.phone'],
      duplicateResolution: EMPTY_DRAFT.duplicateResolution,
    };
    const response: CvReviewRevalidationResponse = {
      applicationId: APPLICATION,
      documentId: DOCUMENT,
      applicationVacancyRevisionId: APPLICATION,
      previousReviewVacancyRevisionId: OTHER,
      reviewVacancyRevisionId: TARGET,
      stage: 'UnderReview',
      applicationRowVersion: UPDATED_APP_ROW,
      requiresConfirmation: true,
      confirmationInvalidated: true,
      review,
      duplicateFlags: flags,
    };
    request.flush(response);
    load([], {
      ...confirmationWorkspace,
      latestReview: review,
      reviewVacancyRevisionId: TARGET,
      applicationRowVersion: UPDATED_APP_ROW,
    });
    expect(render()).toContain('Revalidation created draft version 3');
    expect(component.workspace()?.applicationVacancyRevisionId).toBe(APPLICATION);
    expect(component.workspace()?.reviewVacancyRevisionId).toBe(TARGET);
    expect(component.draft()?.duplicateResolution).toEqual(EMPTY_DRAFT.duplicateResolution);
    expect(button('Confirm saved CV review').disabled).toBe(true);
    http.expectNone(CONFIRM);
    http.expectNone(`${BASE}/stage-transitions`);
  });

  it('does not accept an inconsistent revalidation result or let the user repeat the mutation before refresh', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    load([], confirmationWorkspace);
    component.findApprovedRevisions();
    http.expectOne(REVISIONS).flush(vacancyHistory());
    component.selectApprovedRevision(TARGET);
    component.revalidateSavedReview();
    http.expectOne(REVALIDATE).flush({
      applicationId: APPLICATION,
      documentId: DOCUMENT,
      applicationVacancyRevisionId: APPLICATION,
      previousReviewVacancyRevisionId: OTHER,
      reviewVacancyRevisionId: OTHER,
      stage: 'UnderReview',
      applicationRowVersion: UPDATED_APP_ROW,
      requiresConfirmation: true,
      confirmationInvalidated: false,
      review: { ...confirmedReview, status: 'Draft', confirmedAtUtc: null },
      duplicateFlags: flags,
    });
    expect(render()).toContain('The review response could not be verified');
    expect(component.workspace()?.reviewVacancyRevisionId).toBe(OTHER);
    component.revalidateSavedReview();
    http.expectNone(REVALIDATE);
  });

  it('cancels the ongoing confirmation and clears private history and approval data on session invalidation', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    load([], confirmationWorkspace);
    component.loadReviewHistory(1);
    http.expectOne(reviewHistoryUrl(1)).flush(historyResponse([confirmableDraft]));
    component.inspectReview(FIRST_REVIEW);
    component.findApprovedRevisions();
    http.expectOne(REVISIONS).flush(vacancyHistory());
    component.selectApprovedRevision(TARGET);
    component.confirmSavedReview();
    const pending = http.expectOne(CONFIRM);
    profile.set(null);
    fixture.detectChanges();
    TestBed.tick();
    expect(pending.cancelled).toBe(true);
    expect(component.reviewHistory()).toBeNull();
    expect(component.inspectedReview()).toBeNull();
    expect(component.selectedRevision()).toBeNull();
    expect(component.draft()).toBeNull();
    expect(render()).not.toContain('Verified with candidate');
  });

  it('cancels stale review history and approved revision reads when the application changes', () => {
    load([], confirmationWorkspace);
    component.loadReviewHistory(1);
    component.findApprovedRevisions();
    const history = http.expectOne(reviewHistoryUrl(1));
    const revisions = http.expectOne(REVISIONS);
    params.next(convertToParamMap({ applicationId: OTHER }));
    expect(history.cancelled).toBe(true);
    expect(revisions.cancelled).toBe(true);
    http
      .expectOne(`/api/v1/applications/${OTHER}/cv-review`)
      .flush({ ...workspace, applicationId: OTHER });
    http.expectOne(`/api/v1/applications/${OTHER}/extractions`).flush([]);
    expect(component.reviewHistory()).toBeNull();
    expect(component.approvedRevisions()).toBeNull();
  });
  it('sends the current extraction concurrency fields when revalidating after a terminal run', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    load([failed], {
      ...confirmationWorkspace,
      latestReview: { ...confirmableDraft, extractionRunId: RUN },
      latestExtraction: withExtraction(failed).latestExtraction,
    });
    http.expectOne(RESULT).flush(failed);
    component.findApprovedRevisions();
    http.expectOne(REVISIONS).flush(vacancyHistory());
    component.selectApprovedRevision(TARGET);
    component.revalidateSavedReview();
    const req = http.expectOne({ method: 'POST', url: REVALIDATE });
    expect(req.request.body).toMatchObject({
      expectedExtractionRunId: RUN,
      expectedExtractionRowVersion: EXTRACTION_ROW,
    });
    req.flush(null, { status: 409, statusText: 'Conflict' });
    component.revalidateSavedReview();
    http.expectNone(REVALIDATE);
    expect(render()).toContain('Refresh the workspace before trying again');
  });

  it('excludes target approvals that precede submission within the same millisecond', () => {
    load([], confirmationWorkspace);
    component.findApprovedRevisions();
    const target = revision(TARGET, 2);
    http.expectOne(REVISIONS).flush(
      vacancyHistory([
        {
          ...target,
          submittedAtUtc: '2026-12-02T12:00:00.0000002Z',
          decision: { ...target.decision, atUtc: '2026-12-02T12:00:00.0000001Z' },
        },
      ]),
    );
    expect(component.approvedRevisions()).toEqual([]);
    expect(render()).toContain('No other approved criteria revision');
  });
});
