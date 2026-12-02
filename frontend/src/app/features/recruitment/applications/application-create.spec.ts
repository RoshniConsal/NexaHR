import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { PublicJobsService } from '../public-jobs/public-jobs.service';
import { CvDocumentService } from '../cv-documents/cv-document.service';
import { CvDocument, CV_CONTENT_TYPES } from '../cv-documents/cv-document.models';

import { ApplicationCreate } from './application-create';
import { ApplicationService } from './application.service';
import { ApplicationOperationResponse, SUBMISSION_CONSENT_VERSION } from './application.models';

const JOB = '11111111-1111-4111-8111-111111111111';
const REVISION = '22222222-2222-4222-8222-222222222222';
const CV = '33333333-3333-4333-8333-333333333333';
const USER = '44444444-4444-4444-8444-444444444444';
const APPLICATION = '55555555-5555-4555-8555-555555555555';

const candidate = {
  userId: USER,
  fullName: 'Verification Candidate',
  email: 'candidate@example.test',
  phoneNumber: '+94771234567',
  role: 'Candidate',
  emailConfirmed: true,
  isActive: true,
};

const job = {
  jobId: JOB,
  vacancyRevisionId: REVISION,
  title: 'Verification Developer',
  departmentName: 'Engineering',
  employmentType: 'FullTime',
  location: 'Jaffna',
  workMode: 'Hybrid',
  openings: 2,
  closingDate: '2027-01-31',
  publishedAtUtc: '2026-12-02T10:00:00Z',
  description: 'Synthetic verification vacancy.',
  minimumExperienceYears: 0,
  requiredSkills: ['C#'],
  preferredSkills: ['Angular'],
};

const document: CvDocument = {
  documentId: CV,
  version: 1,
  originalFileName: 'verification.pdf',
  contentType: CV_CONTENT_TYPES.pdf,
  sizeBytes: 1024,
  scanStatus: 'Clean',
  createdAtUtc: '2026-12-02T10:00:00Z',
  scannedAtUtc: '2026-12-02T10:00:01Z',
  canDownload: true,
};

const success: ApplicationOperationResponse = {
  success: true,
  code: 'application_submitted',
  message: 'Submitted.',
  application: {
    applicationId: APPLICATION,
    vacancyId: JOB,
    vacancyRevisionId: REVISION,
    documentId: CV,
    jobTitle: job.title,
    stage: 'Applied',
    appliedAtUtc: '2026-12-02T12:00:00Z',
    updatedAtUtc: null,
    rowVersion: 'AAAAAAAAAAE=',
  },
};

function cvList(items: CvDocument[] = [document]) {
  return {
    items,
    page: 1,
    pageSize: 20,
    totalCount: items.length,
  };
}

describe('ApplicationCreate', () => {
  let fixture: ComponentFixture<ApplicationCreate>;
  let component: ApplicationCreate;

  const profile = signal<typeof candidate | null>(candidate);
  const authenticated = signal(true);

  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const jobs = {
    getDetails: vi.fn(),
  };

  const cvs = {
    list: vi.fn(),
  };

  const applications = {
    list: vi.fn(),
    submit: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();

    profile.set({ ...candidate });
    authenticated.set(true);

    params = new BehaviorSubject(convertToParamMap({ jobId: JOB }));

    jobs.getDetails.mockReturnValue(of(job));
    cvs.list.mockReturnValue(of(cvList()));

    applications.list.mockReturnValue(
      of({
        items: [],
        page: 1,
        pageSize: 1,
        totalCount: 0,
      }),
    );

    applications.submit.mockReturnValue(of(success));

    await TestBed.configureTestingModule({
      imports: [ApplicationCreate],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            profile,
            isAuthenticated: authenticated,
          },
        },
        {
          provide: ActivatedRoute,
          useValue: { paramMap: params },
        },
        {
          provide: PublicJobsService,
          useValue: jobs,
        },
        {
          provide: CvDocumentService,
          useValue: cvs,
        },
        {
          provide: ApplicationService,
          useValue: applications,
        },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function start(): void {
    fixture = TestBed.createComponent(ApplicationCreate);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function selectAndConsent(): void {
    component.selectedId.set(CV);
    component.consent.set(true);
  }

  function failSubmission(status: number, code: string): void {
    applications.submit.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status,
            error: { code },
          }),
      ),
    );
  }

  it('loads the exact selected vacancy', () => {
    start();

    expect(jobs.getDetails).toHaveBeenCalledWith(JOB);
    expect(component.job()?.vacancyRevisionId).toBe(REVISION);
  });

  it('loads candidate CV versions', () => {
    start();

    expect(cvs.list).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
    });

    expect(component.documents()).toEqual([document]);
  });

  it('checks for an existing application to the same vacancy', () => {
    start();

    expect(applications.list).toHaveBeenCalledWith({
      vacancyId: JOB,
      page: 1,
      pageSize: 1,
    });
  });

  it('does not enable submission by default', () => {
    start();

    expect(component.canSubmit()).toBe(false);
  });

  it('requires explicit recruitment consent', () => {
    start();

    component.selectedId.set(CV);

    expect(component.canSubmit()).toBe(false);

    component.submit();

    expect(applications.submit).not.toHaveBeenCalled();
  });

  it('requires an eligible selected CV', () => {
    start();

    component.consent.set(true);

    expect(component.canSubmit()).toBe(false);
  });

  it('rejects a CV not returned by the own CV list', () => {
    start();

    component.selectedId.set('unknown-document');
    component.consent.set(true);

    expect(component.canSubmit()).toBe(false);
  });

  for (const status of ['Pending', 'Infected', 'Failed'] as const) {
    it(`blocks CV scan status ${status}`, () => {
      cvs.list.mockReturnValue(of(cvList([{ ...document, scanStatus: status }])));

      start();
      selectAndConsent();

      expect(component.canSubmit()).toBe(false);
    });
  }

  it('blocks a CV without content permission', () => {
    cvs.list.mockReturnValue(of(cvList([{ ...document, canDownload: false }])));

    start();
    selectAndConsent();

    expect(component.canSubmit()).toBe(false);
  });

  it('blocks a CV without completed scan time', () => {
    cvs.list.mockReturnValue(of(cvList([{ ...document, scannedAtUtc: null }])));

    start();
    selectAndConsent();

    expect(component.canSubmit()).toBe(false);
  });

  it('requires complete contact information', () => {
    profile.set({ ...candidate, phoneNumber: '' });

    start();
    selectAndConsent();

    expect(component.profileComplete()).toBe(false);
    expect(component.canSubmit()).toBe(false);
  });

  it('blocks duplicate applications', () => {
    applications.list.mockReturnValue(
      of({
        items: [],
        page: 1,
        pageSize: 1,
        totalCount: 1,
      }),
    );

    start();
    selectAndConsent();

    expect(component.blocked()).toBe(true);
    expect(component.canSubmit()).toBe(false);
  });

  it('blocks a mismatched vacancy response', () => {
    jobs.getDetails.mockReturnValue(
      of({
        ...job,
        jobId: APPLICATION,
      }),
    );

    start();

    expect(component.blocked()).toBe(true);
    expect(component.job()).toBeNull();
  });

  it('does not request an invalid route job ID', () => {
    params.next(convertToParamMap({ jobId: 'invalid' }));

    start();

    expect(jobs.getDetails).not.toHaveBeenCalled();
    expect(component.error()).toContain('Invalid job');
  });

  it('handles an unavailable public vacancy', () => {
    jobs.getDetails.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

    start();

    expect(component.job()).toBeNull();
    expect(component.canSubmit()).toBe(false);
  });

  it('submits exact vacancy, revision, CV and consent values', () => {
    start();
    selectAndConsent();

    expect(component.canSubmit()).toBe(true);

    component.submit();

    expect(applications.submit).toHaveBeenCalledWith({
      vacancyId: JOB,
      vacancyRevisionId: REVISION,
      documentId: CV,
      consentGranted: true,
      consentTextVersion: SUBMISSION_CONSENT_VERSION,
    });

    expect(component.submitted()?.applicationId).toBe(APPLICATION);
  });

  it('prevents repeated submission after success', () => {
    start();
    selectAndConsent();

    component.submit();
    component.submit();

    expect(applications.submit).toHaveBeenCalledTimes(1);
    expect(component.canSubmit()).toBe(false);
  });

  it('prevents concurrent submissions and navigation', () => {
    const response = new Subject<ApplicationOperationResponse>();

    applications.submit.mockReturnValue(response);

    start();
    selectAndConsent();

    component.submit();
    component.submit();

    expect(applications.submit).toHaveBeenCalledTimes(1);
    expect(component.submitting()).toBe(true);
    expect(component.canLeave()).toBe(false);

    response.next(success);
    response.complete();

    expect(component.submitting()).toBe(false);
    expect(component.canLeave()).toBe(true);
  });

  it('does not accept a mismatched submission response', () => {
    applications.submit.mockReturnValue(
      of({
        ...success,
        application: {
          ...success.application!,
          documentId: USER,
        },
      }),
    );

    start();
    selectAndConsent();

    component.submit();

    expect(component.uncertain()).toBe(true);
    expect(component.submitted()).toBeNull();
    expect(component.canSubmit()).toBe(false);
  });

  it('handles disabled submission without claiming success', () => {
    failSubmission(503, 'submission_not_enabled');

    start();
    selectAndConsent();
    component.submit();

    expect(component.blocked()).toBe(true);
    expect(component.submitted()).toBeNull();
  });

  it('handles a server-detected duplicate application', () => {
    failSubmission(409, 'duplicate_application');

    start();
    selectAndConsent();
    component.submit();

    expect(component.blocked()).toBe(true);
    expect(component.canSubmit()).toBe(false);
  });

  it('handles a stale vacancy revision conflict', () => {
    failSubmission(409, 'vacancy_conflict');

    start();
    selectAndConsent();
    component.submit();

    expect(component.blocked()).toBe(true);
    expect(component.submitted()).toBeNull();
  });

  for (const status of [0, 500, 503]) {
    it(`requires verification after uncertain response ${status}`, () => {
      failSubmission(status, 'unknown_error');

      start();
      selectAndConsent();
      component.submit();
      component.submit();

      expect(component.uncertain()).toBe(true);
      expect(component.submitted()).toBeNull();
      expect(applications.submit).toHaveBeenCalledTimes(1);
    });
  }

  it('clears private records when the session ends', () => {
    start();
    selectAndConsent();

    authenticated.set(false);
    profile.set(null);
    fixture.detectChanges();

    expect(component.documents()).toEqual([]);
    expect(component.job()).toBeNull();
    expect(component.selectedId()).toBe('');
    expect(component.canSubmit()).toBe(false);
  });

  it('blocks submission after account identity changes', () => {
    start();
    selectAndConsent();

    profile.set({
      ...candidate,
      userId: APPLICATION,
    });

    fixture.detectChanges();

    component.submit();

    expect(applications.submit).not.toHaveBeenCalled();
    expect(component.canSubmit()).toBe(false);
  });

  it('blocks submission for an unverified account', () => {
    profile.set({
      ...candidate,
      emailConfirmed: false,
    });

    start();

    expect(jobs.getDetails).not.toHaveBeenCalled();
    expect(component.canSubmit()).toBe(false);
  });

  it('requests confirmation before discarding an unfinished form', () => {
    start();
    selectAndConsent();

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

    expect(component.canLeave()).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('resets CV selection and consent when reloading', () => {
    start();
    selectAndConsent();

    component.load();

    expect(component.selectedId()).toBe('');
    expect(component.consent()).toBe(false);
    expect(component.canSubmit()).toBe(false);
  });
});
