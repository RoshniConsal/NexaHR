import { HttpErrorResponse, HttpResponse } from '@angular/common/http';

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { of, Subject, throwError } from 'rxjs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import { MyCv } from './my-cv';
import { CvDocumentService } from './cv-document.service';

import { CV_CONTENT_TYPES, CvDocument } from './cv-document.models';

const PDF: CvDocument = {
  documentId: '11111111-1111-4111-8111-111111111111',
  version: 1,
  originalFileName: 'verification.pdf',
  contentType: CV_CONTENT_TYPES.pdf,
  sizeBytes: 1024,
  scanStatus: 'Clean',
  createdAtUtc: '2026-12-02T08:00:00Z',
  scannedAtUtc: '2026-12-02T08:00:01Z',
  canDownload: true,
};

const DOCX: CvDocument = {
  ...PDF,
  documentId: '22222222-2222-4222-8222-222222222222',
  version: 2,
  originalFileName: 'verification.docx',
  contentType: CV_CONTENT_TYPES.docx,
};

interface TestProfile {
  userId: string;
  role: string;
  isActive: boolean;
  emailConfirmed: boolean;
}

const PROFILE: TestProfile = {
  userId: 'candidate-test-user',
  role: 'Candidate',
  isActive: true,
  emailConfirmed: true,
};

function contentResponse(
  cv: CvDocument = PDF,
  size = cv.sizeBytes,
  blobType = cv.contentType,
  headerType = cv.contentType,
) {
  return new HttpResponse<Blob>({
    status: 200,
    body: new Blob([new Uint8Array(size)], { type: blobType }),
    headers: undefined,
  }).clone({
    headers: new HttpResponse().headers
      .set('Content-Type', headerType)
      .set('Content-Disposition', 'inline'),
  });
}

describe('MyCv secure content', () => {
  let fixture: ComponentFixture<MyCv>;
  let component: MyCv;

  let profile: ReturnType<typeof signal<TestProfile | null>>;
  let authenticated: ReturnType<typeof signal<boolean>>;

  let service: {
    list: ReturnType<typeof vi.fn>;
    getDetails: ReturnType<typeof vi.fn>;
    getContent: ReturnType<typeof vi.fn>;
  };

  const createUrl = vi.fn();
  const revokeUrl = vi.fn();

  let clickSpy: ReturnType<typeof vi.spyOn>;

  function selectDocument(cv: CvDocument = PDF): void {
    service.getDetails.mockReturnValue(of(cv));
    component.viewDetails(cv.documentId);
  }

  beforeEach(async () => {
    profile = signal<TestProfile | null>({ ...PROFILE });
    authenticated = signal(true);

    createUrl.mockReset();
    createUrl.mockReturnValue('blob:hr360-private-test');

    revokeUrl.mockReset();

    vi.stubGlobal(
      'URL',
      Object.assign(class extends URL {}, {
        createObjectURL: createUrl,
        revokeObjectURL: revokeUrl,
      }),
    );

    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    service = {
      list: vi.fn().mockReturnValue(
        of({
          items: [PDF, DOCX],
          page: 1,
          pageSize: 20,
          totalCount: 2,
        }),
      ),
      getDetails: vi.fn().mockReturnValue(of(PDF)),
      getContent: vi.fn().mockReturnValue(of(contentResponse())),
    };

    await TestBed.configureTestingModule({
      imports: [MyCv],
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
          provide: CvDocumentService,
          useValue: service,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(MyCv);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('requests inline content for the exact PDF document', () => {
    selectDocument();

    component.previewDocument();

    expect(service.getContent).toHaveBeenCalledWith(PDF.documentId, 'inline');

    expect(component.previewPdf()).not.toBeNull();
    expect(createUrl).not.toHaveBeenCalled();
  });

  it('hands off private PDF data to the shared canvas preview', () => {
    selectDocument();

    component.previewDocument();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('app-pdf-preview canvas')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('iframe')).toBeNull();
    expect(component.previewPdf()?.type).toBe('application/pdf');
    expect(createUrl).not.toHaveBeenCalled();
  });

  it('releases preview data when closed', () => {
    selectDocument();

    component.previewDocument();
    component.closePreview();

    expect(component.previewPdf()).toBeNull();

    expect(revokeUrl).not.toHaveBeenCalled();
  });

  it('releases preview data when document details close', () => {
    selectDocument();

    component.previewDocument();
    component.closeDetails();

    expect(component.previewPdf()).toBeNull();
    expect(component.selectedDocument()).toBeNull();
    expect(revokeUrl).not.toHaveBeenCalled();
  });

  it('releases the old preview when another document is selected', () => {
    selectDocument();

    component.previewDocument();

    selectDocument(DOCX);

    expect(component.previewPdf()).toBeNull();
    expect(revokeUrl).not.toHaveBeenCalled();
  });

  it.each(['attachment', ''])('rejects unexpected PDF preview disposition %j', (disposition) => {
    selectDocument();
    const response = contentResponse();
    service.getContent.mockReturnValue(
      of(
        response.clone({
          headers: response.headers.set('Content-Disposition', disposition),
        }),
      ),
    );

    component.previewDocument();

    expect(component.previewPdf()).toBeNull();
    expect(component.contentError()).toContain('could not be verified');
  });

  it('releases the preview during a CV list refresh', () => {
    selectDocument();
    component.previewDocument();

    component.load();

    expect(component.previewPdf()).toBeNull();
  });

  it('downloads a clean PDF using attachment disposition', () => {
    selectDocument();

    component.downloadDocument();

    expect(service.getContent).toHaveBeenCalledWith(PDF.documentId, 'attachment');

    expect(clickSpy).toHaveBeenCalledTimes(1);

    expect(component.contentMessage()).toContain('Download requested');
  });

  it('downloads a clean DOCX using attachment disposition', () => {
    selectDocument(DOCX);

    service.getContent.mockReturnValue(of(contentResponse(DOCX)));

    component.downloadDocument();

    expect(service.getContent).toHaveBeenCalledWith(DOCX.documentId, 'attachment');

    expect(clickSpy).toHaveBeenCalledTimes(1);
  });

  it('blocks DOCX inline preview', () => {
    selectDocument(DOCX);

    component.previewDocument();

    expect(service.getContent).not.toHaveBeenCalled();
    expect(createUrl).not.toHaveBeenCalled();
  });

  it('does not render a PDF preview button for DOCX', () => {
    selectDocument(DOCX);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Preview PDF');
  });

  it.each(['Pending', 'Infected', 'Failed', 'Unexpected'])(
    'blocks all content access for %s status',
    (scanStatus) => {
      selectDocument({
        ...PDF,
        scanStatus,
        canDownload: false,
      });

      component.previewDocument();
      component.downloadDocument();

      expect(service.getContent).not.toHaveBeenCalled();
      expect(createUrl).not.toHaveBeenCalled();
    },
  );

  it('blocks clean documents without download permission', () => {
    selectDocument({
      ...PDF,
      canDownload: false,
    });

    component.downloadDocument();

    expect(service.getContent).not.toHaveBeenCalled();
  });

  it('blocks unsupported document content types', () => {
    selectDocument({
      ...PDF,
      contentType: 'text/html',
    });

    component.downloadDocument();

    expect(service.getContent).not.toHaveBeenCalled();
  });

  it('blocks content access without selected metadata', () => {
    component.previewDocument();
    component.downloadDocument();

    expect(service.getContent).not.toHaveBeenCalled();
  });

  it('rejects empty binary content', () => {
    selectDocument();

    service.getContent.mockReturnValue(of(contentResponse(PDF, 0)));

    component.previewDocument();

    expect(createUrl).not.toHaveBeenCalled();

    expect(component.contentError()).toContain('could not be verified');
  });

  it('rejects mismatched binary file size', () => {
    selectDocument();

    service.getContent.mockReturnValue(of(contentResponse(PDF, 512)));

    component.downloadDocument();

    expect(createUrl).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();
  });

  it('rejects mismatched response MIME type', () => {
    selectDocument();

    service.getContent.mockReturnValue(
      of(contentResponse(PDF, PDF.sizeBytes, PDF.contentType, 'text/html')),
    );

    component.previewDocument();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it('rejects mismatched Blob MIME type', () => {
    selectDocument();

    service.getContent.mockReturnValue(of(contentResponse(PDF, PDF.sizeBytes, 'text/html')));

    component.previewDocument();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it('rejects a missing binary response body', () => {
    selectDocument();

    service.getContent.mockReturnValue(
      of(
        new HttpResponse<Blob>({
          status: 200,
          body: null,
        }),
      ),
    );

    component.downloadDocument();

    expect(createUrl).not.toHaveBeenCalled();
  });

  it.each([401, 403, 404, 500])('handles HTTP %s without exposing binary content', (status) => {
    selectDocument();

    service.getContent.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

    component.previewDocument();

    expect(component.contentError()).not.toBe('');
    expect(component.contentLoading()).toBe(false);
    expect(component.previewPdf()).toBeNull();
    expect(createUrl).not.toHaveBeenCalled();
  });

  it('prevents duplicate concurrent content requests', () => {
    selectDocument();

    const pending = new Subject<HttpResponse<Blob>>();

    service.getContent.mockReturnValue(pending);

    component.previewDocument();
    component.downloadDocument();

    expect(service.getContent).toHaveBeenCalledTimes(1);
    expect(component.contentLoading()).toBe(true);

    pending.next(contentResponse());
    pending.complete();

    expect(component.contentLoading()).toBe(false);
  });

  it('cancels pending content when details close', () => {
    selectDocument();

    const pending = new Subject<HttpResponse<Blob>>();

    service.getContent.mockReturnValue(pending);

    component.previewDocument();
    component.closeDetails();

    pending.next(contentResponse());
    pending.complete();

    expect(createUrl).not.toHaveBeenCalled();
    expect(component.contentLoading()).toBe(false);
  });

  it('blocks content when authentication expires', () => {
    selectDocument();

    authenticated.set(false);

    component.previewDocument();

    expect(service.getContent).not.toHaveBeenCalled();
  });

  it('blocks content for a non-Candidate profile', () => {
    selectDocument();

    profile.set({
      ...PROFILE,
      role: 'CEO',
    });

    component.downloadDocument();

    expect(service.getContent).not.toHaveBeenCalled();
  });

  it('blocks content for inactive accounts', () => {
    selectDocument();

    profile.set({
      ...PROFILE,
      isActive: false,
    });

    component.downloadDocument();

    expect(service.getContent).not.toHaveBeenCalled();
  });

  it('blocks content for unverified accounts', () => {
    selectDocument();

    profile.set({
      ...PROFILE,
      emailConfirmed: false,
    });

    component.downloadDocument();

    expect(service.getContent).not.toHaveBeenCalled();
  });

  it('rejects an in-flight response after identity changes', () => {
    selectDocument();

    const pending = new Subject<HttpResponse<Blob>>();

    service.getContent.mockReturnValue(pending);

    component.previewDocument();

    profile.set({
      ...PROFILE,
      userId: 'another-candidate',
    });

    pending.next(contentResponse());
    pending.complete();

    expect(createUrl).not.toHaveBeenCalled();
    expect(component.previewPdf()).toBeNull();
  });

  it('clears private preview and metadata after logout', () => {
    selectDocument();

    component.previewDocument();

    authenticated.set(false);
    profile.set(null);

    fixture.detectChanges();
    TestBed.tick();

    expect(component.previewPdf()).toBeNull();
    expect(component.selectedDocument()).toBeNull();
    expect(component.documents()).toEqual([]);
    expect(revokeUrl).not.toHaveBeenCalled();
  });

  it('removes the mounted preview when the authenticated identity changes', () => {
    selectDocument();
    component.previewDocument();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-pdf-preview')).not.toBeNull();

    profile.set({ ...profile()!, userId: 'different-user' });
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();

    expect(component.previewPdf()).toBeNull();
    expect(fixture.nativeElement.querySelector('app-pdf-preview')).toBeNull();
  });

  it('releases temporary download URLs when destroyed', () => {
    selectDocument();

    component.downloadDocument();

    fixture.destroy();

    expect(revokeUrl).toHaveBeenCalledWith('blob:hr360-private-test');
  });

  it('releases preview data when destroyed', () => {
    selectDocument();

    component.previewDocument();

    fixture.destroy();

    expect(component.previewPdf()).toBeNull();

    expect(revokeUrl).not.toHaveBeenCalled();
  });

  it('warns before browser refresh with a selected CV', () => {
    component.selectedFile.set(new File(['sample'], 'verification.pdf'));

    const event = new Event('beforeunload', {
      cancelable: true,
    });

    component.beforeUnload(event as BeforeUnloadEvent);

    expect(event.defaultPrevented).toBe(true);
  });

  it('warns before browser refresh during upload', () => {
    component.uploading.set(true);

    const event = new Event('beforeunload', {
      cancelable: true,
    });

    component.beforeUnload(event as BeforeUnloadEvent);

    expect(event.defaultPrevented).toBe(true);
  });

  it('allows browser refresh when no upload is pending', () => {
    const event = new Event('beforeunload', {
      cancelable: true,
    });

    component.beforeUnload(event as BeforeUnloadEvent);

    expect(event.defaultPrevented).toBe(false);
  });
});
