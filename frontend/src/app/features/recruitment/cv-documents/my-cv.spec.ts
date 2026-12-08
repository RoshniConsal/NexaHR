import { HttpErrorResponse, HttpEvent, HttpEventType, HttpResponse } from '@angular/common/http';

import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MyCv } from './my-cv';
import { AuthService } from '../../../core/auth/auth.service';
import { CvDocumentService } from './cv-document.service';

import {
  CV_CONTENT_TYPES,
  CvDocument,
  CvDocumentOperationResponse,
  MAX_CV_FILE_SIZE,
} from './cv-document.models';

const DOCUMENT: CvDocument = {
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

function pageResult(items: CvDocument[] = [DOCUMENT], page = 1, totalCount = items.length) {
  return {
    items,
    page,
    pageSize: 20,
    totalCount,
  };
}

function uploadResult(document = DOCUMENT) {
  return new HttpResponse<CvDocumentOperationResponse>({
    status: 201,
    body: {
      success: true,
      code: 'recorded',
      message: 'CV recorded.',
      document,
    },
  });
}

describe('MyCv', () => {
  let fixture: ComponentFixture<MyCv>;
  let component: MyCv;

  let service: {
    list: ReturnType<typeof vi.fn>;
    getDetails: ReturnType<typeof vi.fn>;
    upload: ReturnType<typeof vi.fn>;
  };

  function selectFile(file = new File(['sample'], 'verification.pdf')): HTMLInputElement {
    const input = document.createElement('input');
    input.type = 'file';

    Object.defineProperty(input, 'files', {
      configurable: true,
      value: {
        item: (index: number) => (index === 0 ? file : null),
        length: 1,
      },
    });

    component.selectFile({
      target: input,
    } as unknown as Event);

    return input;
  }

  beforeEach(async () => {
    service = {
      list: vi.fn().mockReturnValue(of(pageResult())),
      getDetails: vi.fn().mockReturnValue(of(DOCUMENT)),
      upload: vi.fn().mockReturnValue(of(uploadResult())),
    };

    await TestBed.configureTestingModule({
      imports: [MyCv],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: () => true,
            profile: () => ({
              userId: 'candidate-test-user',
              role: 'Candidate',
              isActive: true,
              emailConfirmed: true,
            }),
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
    vi.restoreAllMocks();
  });

  it('loads the candidate own CV versions', () => {
    expect(service.list).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
    });

    expect(component.documents()).toEqual([DOCUMENT]);
    expect(component.loading()).toBe(false);
  });

  it('renders the returned filename', () => {
    expect(fixture.nativeElement.textContent).toContain('verification.pdf');
  });

  it('renders the empty state', () => {
    service.list.mockReturnValue(of(pageResult([])));

    component.load(1);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No CV versions found');
  });

  it('shows loading until the list request completes', () => {
    const pending = new Subject<ReturnType<typeof pageResult>>();

    service.list.mockReturnValue(pending);

    component.load();

    expect(component.loading()).toBe(true);

    pending.next(pageResult());
    pending.complete();

    expect(component.loading()).toBe(false);
  });

  it('handles list failure and allows manual retry', () => {
    service.list.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })));

    component.load();

    expect(component.listError()).not.toBe('');

    component.load();

    expect(component.listError()).toBe('');
    expect(component.documents()).toEqual([DOCUMENT]);
  });

  it('supports next page navigation', () => {
    service.list.mockReturnValue(of(pageResult([DOCUMENT], 1, 25)));

    component.load(1);

    service.list.mockReturnValue(of(pageResult([DOCUMENT], 2, 25)));

    component.nextPage();

    expect(service.list).toHaveBeenLastCalledWith({
      page: 2,
      pageSize: 20,
    });

    expect(component.page()).toBe(2);
  });

  it('supports previous page navigation', () => {
    service.list.mockReturnValue(of(pageResult([DOCUMENT], 2, 25)));

    component.load(2);

    service.list.mockReturnValue(of(pageResult([DOCUMENT], 1, 25)));

    component.previousPage();

    expect(component.page()).toBe(1);
  });

  it('prevents pagination outside available pages', () => {
    service.list.mockClear();

    component.previousPage();
    component.nextPage();

    expect(service.list).not.toHaveBeenCalled();
  });

  it('disables upload without a selected file', () => {
    expect(component.canUpload()).toBe(false);
  });

  it('accepts a valid PDF selection', () => {
    selectFile();

    expect(component.selectedFile()?.name).toBe('verification.pdf');

    expect(component.canUpload()).toBe(true);
  });

  it('accepts a valid DOCX selection', () => {
    selectFile(new File(['sample'], 'verification.docx'));

    expect(component.canUpload()).toBe(true);
  });

  it('rejects unsupported extensions', () => {
    selectFile(new File(['sample'], 'verification.exe'));

    expect(component.selectedFile()).toBeNull();
    expect(component.uploadError()).toContain('PDF or DOCX');
  });

  it('rejects empty files', () => {
    selectFile(new File([], 'verification.pdf'));

    expect(component.canUpload()).toBe(false);
    expect(component.uploadError()).toContain('empty');
  });

  it('rejects oversized files', () => {
    selectFile(new File([new Uint8Array(MAX_CV_FILE_SIZE + 1)], 'verification.pdf'));

    expect(component.canUpload()).toBe(false);
    expect(component.uploadError()).toContain('5 MB');
  });

  it('clears a selected file', () => {
    const input = selectFile();

    component.clearFile(input);

    expect(component.selectedFile()).toBeNull();
    expect(component.canUpload()).toBe(false);
  });

  it('uploads a clean CV and refreshes version history', () => {
    const input = selectFile();

    service.list.mockClear();

    component.upload(input);

    expect(service.upload).toHaveBeenCalledTimes(1);
    expect(component.uploadMessage()).toContain('successfully');
    expect(component.uploadWarning()).toBe(false);
    expect(component.selectedFile()).toBeNull();

    expect(service.list).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
    });
  });

  it.each(['Pending', 'Infected', 'Failed'])(
    'shows a warning for recorded %s documents',
    (scanStatus) => {
      service.upload.mockReturnValue(
        of(
          uploadResult({
            ...DOCUMENT,
            scanStatus,
            canDownload: false,
          }),
        ),
      );

      component.upload(selectFile());

      expect(component.uploadWarning()).toBe(true);

      expect(component.uploadMessage()).toContain('not available for use');

      expect(component.uploadMessage()).toContain(scanStatus);
    },
  );

  it('blocks duplicate submissions during upload', () => {
    const pending = new Subject<HttpEvent<CvDocumentOperationResponse>>();

    service.upload.mockReturnValue(pending);

    const input = selectFile();

    component.upload(input);
    component.upload(input);

    expect(component.uploading()).toBe(true);
    expect(component.canUpload()).toBe(false);
    expect(service.upload).toHaveBeenCalledTimes(1);

    pending.next(uploadResult());
    pending.complete();

    expect(component.uploading()).toBe(false);
  });

  it('handles known upload progress', () => {
    const pending = new Subject<HttpEvent<CvDocumentOperationResponse>>();

    service.upload.mockReturnValue(pending);

    component.upload(selectFile());

    pending.next({
      type: HttpEventType.UploadProgress,
      loaded: 50,
      total: 100,
    });

    expect(component.uploadProgress()).toBe(50);

    pending.next(uploadResult());
    pending.complete();
  });

  it('supports indeterminate upload progress', () => {
    const pending = new Subject<HttpEvent<CvDocumentOperationResponse>>();

    service.upload.mockReturnValue(pending);

    component.upload(selectFile());

    pending.next({
      type: HttpEventType.UploadProgress,
      loaded: 50,
    });

    expect(component.uploadProgress()).toBeNull();

    pending.next(uploadResult());
    pending.complete();
  });

  it('handles a rejected oversized upload', () => {
    service.upload.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 413 })));

    component.upload(selectFile());

    expect(component.uploadError()).toContain('5 MB');
    expect(component.uploadUncertain()).toBe(false);
    expect(component.uploading()).toBe(false);
  });

  it.each([0, 500, 503])('blocks blind retry after uncertain HTTP status %s', (status) => {
    service.upload.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

    const input = selectFile();

    component.upload(input);
    component.upload(input);

    expect(component.uploadUncertain()).toBe(true);
    expect(component.canUpload()).toBe(false);
    expect(service.upload).toHaveBeenCalledTimes(1);
  });

  it('requires acknowledgement after an uncertain upload', () => {
    service.upload.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

    const input = selectFile();

    component.upload(input);

    component.acknowledgeUploadUncertainty(input);

    expect(component.uploadUncertain()).toBe(false);
    expect(component.selectedFile()).toBeNull();
    expect(component.canUpload()).toBe(false);
  });

  it('blocks acknowledgement if version refresh failed', () => {
    service.upload.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

    service.list.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    const input = selectFile();

    component.upload(input);
    component.acknowledgeUploadUncertainty(input);

    expect(component.uploadUncertain()).toBe(true);
  });

  it('blocks retry when the upload response is incomplete', () => {
    service.upload.mockReturnValue(
      of(
        new HttpResponse<CvDocumentOperationResponse>({
          status: 201,
          body: null,
        }),
      ),
    );

    component.upload(selectFile());

    expect(component.uploadUncertain()).toBe(true);
    expect(component.canUpload()).toBe(false);
  });

  it('loads metadata using the exact document ID', () => {
    component.viewDetails(DOCUMENT.documentId);

    expect(service.getDetails).toHaveBeenCalledWith(DOCUMENT.documentId);

    expect(component.selectedDocument()).toEqual(DOCUMENT);
  });

  it('rejects mismatched metadata identity', () => {
    service.getDetails.mockReturnValue(
      of({
        ...DOCUMENT,
        documentId: 'unexpected-document',
      }),
    );

    component.viewDetails(DOCUMENT.documentId);

    expect(component.selectedDocument()).toBeNull();

    expect(component.detailsError()).toContain('identity');
  });

  it('handles inaccessible metadata', () => {
    service.getDetails.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

    component.viewDetails(DOCUMENT.documentId);

    expect(component.selectedDocument()).toBeNull();
    expect(component.detailsError()).toContain('unavailable');
  });

  it('closes document details', () => {
    component.viewDetails(DOCUMENT.documentId);

    component.closeDetails();

    expect(component.selectedDocument()).toBeNull();
    expect(component.detailsError()).toBe('');
    expect(component.detailsLoading()).toBe(false);
  });

  it('cancels stale metadata requests', () => {
    const pending = new Subject<CvDocument>();

    service.getDetails.mockReturnValueOnce(pending);

    component.viewDetails(DOCUMENT.documentId);

    const second = {
      ...DOCUMENT,
      documentId: '22222222-2222-4222-8222-222222222222',
    };

    service.getDetails.mockReturnValueOnce(of(second));

    component.viewDetails(second.documentId);

    pending.next(DOCUMENT);
    pending.complete();

    expect(component.selectedDocument()).toEqual(second);
  });

  it('blocks unknown security status', () => {
    expect(component.scanLabel('Unexpected')).toBe('Unavailable');

    expect(
      component.canAccessCv({
        ...DOCUMENT,
        scanStatus: 'Unexpected',
      }),
    ).toBe(false);
  });

  it('allows navigation without a selected file', () => {
    expect(component.canLeave()).toBe(true);
  });

  it('respects cancellation of unsaved file navigation', () => {
    selectFile();

    vi.spyOn(window, 'confirm').mockReturnValue(false);

    expect(component.canLeave()).toBe(false);
  });

  it('allows confirmed unsaved file navigation', () => {
    selectFile();

    vi.spyOn(window, 'confirm').mockReturnValue(true);

    expect(component.canLeave()).toBe(true);
  });

  it('blocks navigation during upload', () => {
    const pending = new Subject<HttpEvent<CvDocumentOperationResponse>>();

    service.upload.mockReturnValue(pending);

    component.upload(selectFile());

    expect(component.canLeave()).toBe(false);

    pending.next(uploadResult());
    pending.complete();
  });
});
