import { HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { AppRole, UserProfile } from '../../../core/auth/auth.models';

import { CV_CONTENT_TYPES, MAX_CV_FILE_SIZE } from '../cv-documents/cv-document.models';

import { CvDocumentService } from '../cv-documents/cv-document.service';
import { ApplicationService } from './application.service';
import { ApplicationDetails, ApplicationTimelineResponse } from './application.models';

import { HrApplicationDetails } from './hr-application-details';

const HR_ID = '11111111-1111-4111-8111-111111111111';
const APP_ID = '22222222-2222-4222-8222-222222222222';
const CV_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_ID = '99999999-9999-4999-8999-999999999999';

const PDF = CV_CONTENT_TYPES.pdf;
const DOCX = CV_CONTENT_TYPES.docx;

const PROFILE: UserProfile = {
  userId: HR_ID,
  fullName: 'Verification HR',
  email: 'hr@example.test',
  phoneNumber: null,
  role: 'HRManager',
  emailConfirmed: true,
  isActive: true,
};

const APPLICATION: ApplicationDetails = {
  applicationId: APP_ID,
  vacancyId: '44444444-4444-4444-8444-444444444444',
  vacancyRevisionId: '55555555-5555-4555-8555-555555555555',
  documentId: CV_ID,
  candidateUserId: '66666666-6666-4666-8666-666666666666',
  candidateName: 'Synthetic Candidate',
  jobTitle: 'Software Developer',
  departmentName: 'Engineering',
  stage: 'Applied',
  appliedAtUtc: '2026-12-02T10:00:00Z',
  updatedAtUtc: null,
  rowVersion: 'AAAAAAAAAAE=',
  aiConsents: null,
  aiConsentPolicy: null,
};

const TIMELINE: ApplicationTimelineResponse = {
  applicationId: APP_ID,
  currentStage: 'Applied',
  events: [],
};

function response(
  mime = PDF as string,
  disposition = 'inline',
  size = 128,
  blobMime = mime,
  status = 200,
): HttpResponse<Blob> {
  return new HttpResponse<Blob>({
    status,
    body: new Blob([new Uint8Array(size)], {
      type: blobMime,
    }),
    headers: new HttpHeaders({
      'Content-Type': mime,
      'Content-Disposition': `${disposition}; filename="verification.cv"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    }),
  });
}

describe('HR submitted CV security', () => {
  let fixture: ComponentFixture<HrApplicationDetails>;
  let component: HrApplicationDetails;

  let profile: ReturnType<typeof signal<UserProfile | null>>;
  let authenticated: ReturnType<typeof signal<boolean>>;

  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const getDetails = vi.fn();
  const getTimeline = vi.fn();
  const getContent = vi.fn();
  const getCvDetails = vi.fn();
  const listCv = vi.fn();

  const createUrl = vi.fn();
  const revokeUrl = vi.fn();

  let clickSpy: ReturnType<typeof vi.spyOn>;
  let downloadedName: string;

  beforeEach(async () => {
    profile = signal<UserProfile | null>({ ...PROFILE });
    authenticated = signal(true);

    params = new BehaviorSubject(convertToParamMap({ applicationId: APP_ID }));

    getDetails.mockReset().mockReturnValue(of(APPLICATION));
    getTimeline.mockReset().mockReturnValue(of(TIMELINE));
    getContent.mockReset().mockReturnValue(of(response()));

    getCvDetails.mockReset();
    listCv.mockReset();

    createUrl.mockReset().mockReturnValue('blob:hr360-hr-private');
    revokeUrl.mockReset();

    downloadedName = '';

    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, {
        createObjectURL: createUrl,
        revokeObjectURL: revokeUrl,
      }),
    );

    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedName = this.download;
    });

    await TestBed.configureTestingModule({
      imports: [HrApplicationDetails],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: params.asObservable(),
          },
        },
        {
          provide: AuthService,
          useValue: {
            profile,
            isAuthenticated: authenticated,
          },
        },
        {
          provide: ApplicationService,
          useValue: {
            getDetails,
            getTimeline,
          },
        },
        {
          provide: CvDocumentService,
          useValue: {
            getContent,
            getDetails: getCvDetails,
            list: listCv,
          },
        },
      ],
    }).compileComponents();
  });

  function start(): void {
    fixture = TestBed.createComponent(HrApplicationDetails);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('requests only the submitted CV document ID', () => {
    start();

    component.openSubmittedCv();

    expect(getContent).toHaveBeenCalledWith(CV_ID, 'inline');
    expect(getCvDetails).not.toHaveBeenCalled();
    expect(listCv).not.toHaveBeenCalled();
    expect(component.previewPdf()).not.toBeNull();
  });

  it('does not automatically retrieve CV content', () => {
    start();

    expect(getContent).not.toHaveBeenCalled();
  });

  it('hands off private PDF data to the shared canvas preview', () => {
    start();

    component.openSubmittedCv();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-pdf-preview canvas')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('iframe')).toBeNull();
    expect(component.previewPdf()?.type).toBe('application/pdf');
    expect(createUrl).not.toHaveBeenCalled();
  });

  it('releases the PDF data when preview closes', () => {
    start();

    component.openSubmittedCv();
    component.closePreview();

    expect(component.previewPdf()).toBeNull();
    expect(revokeUrl).not.toHaveBeenCalled();
  });

  it('downloads PDF with attachment disposition', () => {
    getContent.mockReturnValue(of(response(PDF, 'attachment')));

    start();
    component.downloadSubmittedCv();

    expect(getContent).toHaveBeenCalledWith(CV_ID, 'attachment');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(downloadedName).toBe(`submitted-cv-${CV_ID}.pdf`);
    expect(component.previewPdf()).toBeNull();
  });

  it('downloads DOCX without starting a PDF preview', () => {
    getContent.mockReturnValue(of(response(DOCX, 'attachment')));

    start();
    component.openSubmittedCv();

    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(downloadedName).toBe(`submitted-cv-${CV_ID}.docx`);
    expect(component.previewPdf()).toBeNull();
    expect(component.contentMessage()).toContain('DOCX preview is unavailable');
  });

  it('supports explicit DOCX download', () => {
    getContent.mockReturnValue(of(response(DOCX, 'attachment')));

    start();
    component.downloadSubmittedCv();

    expect(getContent).toHaveBeenCalledWith(CV_ID, 'attachment');
    expect(downloadedName).toBe(`submitted-cv-${CV_ID}.docx`);
  });

  it('rejects empty content', () => {
    getContent.mockReturnValue(of(response(PDF, 'inline', 0)));

    start();
    component.openSubmittedCv();

    expect(createUrl).not.toHaveBeenCalled();
    expect(component.contentError()).toContain('could not be verified');
  });

  it('rejects content larger than the backend CV limit', () => {
    getContent.mockReturnValue(of(response(PDF, 'inline', MAX_CV_FILE_SIZE + 1)));

    start();
    component.openSubmittedCv();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it('rejects unsupported HTML content', () => {
    getContent.mockReturnValue(of(response('text/html')));

    start();
    component.openSubmittedCv();

    expect(createUrl).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('rejects mismatched Blob MIME type', () => {
    getContent.mockReturnValue(of(response(PDF, 'inline', 128, 'text/html')));

    start();
    component.openSubmittedCv();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it('rejects unexpected HTTP success status', () => {
    getContent.mockReturnValue(of(response(PDF, 'inline', 128, PDF, 206)));

    start();
    component.openSubmittedCv();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it('rejects missing response body', () => {
    getContent.mockReturnValue(of(response().clone({ body: null })));

    start();
    component.openSubmittedCv();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it('rejects missing MIME headers', () => {
    getContent.mockReturnValue(of(response().clone({ headers: new HttpHeaders() })));

    start();
    component.openSubmittedCv();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it('rejects missing disposition header', () => {
    getContent.mockReturnValue(
      of(
        response().clone({
          headers: new HttpHeaders({ 'Content-Type': PDF }),
        }),
      ),
    );

    start();
    component.openSubmittedCv();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it('rejects unexpected inline DOCX content', () => {
    getContent.mockReturnValue(of(response(DOCX, 'inline')));

    start();
    component.openSubmittedCv();

    expect(createUrl).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('rejects inline content for explicit download', () => {
    start();

    component.downloadSubmittedCv();

    expect(createUrl).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it.each([0, 401, 403, 404, 503, 500])(
    'handles HTTP %s without exposing private content',
    (status) => {
      getContent.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

      start();
      component.openSubmittedCv();

      expect(component.contentError()).not.toBe('');
      expect(component.contentLoading()).toBe(false);
      expect(component.previewPdf()).toBeNull();
      expect(createUrl).not.toHaveBeenCalled();
    },
  );

  it('prevents concurrent content requests', () => {
    const pending = new Subject<HttpResponse<Blob>>();

    getContent.mockReturnValue(pending);

    start();

    component.openSubmittedCv();
    component.downloadSubmittedCv();

    expect(getContent).toHaveBeenCalledTimes(1);
    expect(component.contentLoading()).toBe(true);

    pending.next(response());
    pending.complete();

    expect(component.contentLoading()).toBe(false);
  });

  it.each<AppRole>(['CEO', 'Candidate', 'Employee'])('blocks HR CV access for %s', (role) => {
    profile.set({ ...PROFILE, role });

    start();
    component.openSubmittedCv();

    expect(getContent).not.toHaveBeenCalled();
  });

  it('blocks anonymous access', () => {
    authenticated.set(false);
    profile.set(null);

    start();
    component.openSubmittedCv();

    expect(getContent).not.toHaveBeenCalled();
  });

  it('blocks inactive HR accounts', () => {
    profile.set({ ...PROFILE, isActive: false });

    start();
    component.openSubmittedCv();

    expect(getContent).not.toHaveBeenCalled();
  });

  it('blocks unverified HR accounts', () => {
    profile.set({ ...PROFILE, emailConfirmed: false });

    start();
    component.openSubmittedCv();

    expect(getContent).not.toHaveBeenCalled();
  });

  it('blocks access without verified application details', () => {
    getDetails.mockReturnValue(of({ ...APPLICATION, documentId: 'invalid' }));

    start();
    component.openSubmittedCv();

    expect(getContent).not.toHaveBeenCalled();
  });

  it('blocks access while application details are loading', () => {
    getDetails.mockReturnValue(new Subject<ApplicationDetails>());

    start();
    component.openSubmittedCv();

    expect(getContent).not.toHaveBeenCalled();
  });

  it('rejects in-flight content after HR identity changes', () => {
    const pending = new Subject<HttpResponse<Blob>>();

    getContent.mockReturnValue(pending);

    start();
    component.openSubmittedCv();

    profile.set({ ...PROFILE, userId: OTHER_ID });

    pending.next(response());
    pending.complete();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it('clears private preview after logout', () => {
    start();
    component.openSubmittedCv();

    authenticated.set(false);
    profile.set(null);

    fixture.detectChanges();
    TestBed.tick();

    expect(component.previewPdf()).toBeNull();
    expect(component.application()).toBeNull();
    expect(revokeUrl).not.toHaveBeenCalled();
  });

  it('removes the mounted preview when the authenticated identity changes', () => {
    start();
    component.openSubmittedCv();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-pdf-preview')).not.toBeNull();

    profile.set({ ...profile()!, userId: 'different-user' });
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();

    expect(component.previewPdf()).toBeNull();
    expect(fixture.nativeElement.querySelector('app-pdf-preview')).toBeNull();
  });

  it('cancels pending content after logout', () => {
    const pending = new Subject<HttpResponse<Blob>>();

    getContent.mockReturnValue(pending);

    start();
    component.openSubmittedCv();

    authenticated.set(false);
    profile.set(null);

    fixture.detectChanges();
    TestBed.tick();

    expect(pending.observed).toBe(false);
    expect(component.contentLoading()).toBe(false);
  });

  it('releases preview data when the application is refreshed', () => {
    start();
    component.openSubmittedCv();

    component.load();

    expect(component.previewPdf()).toBeNull();
    expect(revokeUrl).not.toHaveBeenCalled();
  });

  it('cancels pending CV content when application changes', () => {
    const pending = new Subject<HttpResponse<Blob>>();

    getContent.mockReturnValue(pending);

    start();
    component.openSubmittedCv();

    getDetails.mockReturnValue(of({ ...APPLICATION, applicationId: OTHER_ID }));

    getTimeline.mockReturnValue(of({ ...TIMELINE, applicationId: OTHER_ID }));

    params.next(convertToParamMap({ applicationId: OTHER_ID }));

    expect(pending.observed).toBe(false);

    pending.next(response());
    pending.complete();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it('releases preview data when the component is destroyed', () => {
    start();
    component.openSubmittedCv();

    fixture.destroy();

    expect(component.previewPdf()).toBeNull();

    expect(revokeUrl).not.toHaveBeenCalled();
  });

  it('releases download URL when component is destroyed', () => {
    getContent.mockReturnValue(of(response(PDF, 'attachment')));

    start();
    component.downloadSubmittedCv();

    fixture.destroy();

    expect(revokeUrl).toHaveBeenCalled();
  });

  it('cancels pending content when component is destroyed', () => {
    const pending = new Subject<HttpResponse<Blob>>();

    getContent.mockReturnValue(pending);

    start();
    component.openSubmittedCv();

    fixture.destroy();

    expect(pending.observed).toBe(false);
  });
});
