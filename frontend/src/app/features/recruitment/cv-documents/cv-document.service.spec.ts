import { HttpEventType, provideHttpClient } from '@angular/common/http';

import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { CvDocumentService } from './cv-document.service';
import { CV_CONTENT_TYPES, CvDocument } from './cv-document.models';

const URL = '/api/v1/cv-documents';
const ID = '11111111-1111-4111-8111-111111111111';

const document: CvDocument = {
  documentId: ID,
  version: 1,
  originalFileName: 'verification.pdf',
  contentType: CV_CONTENT_TYPES.pdf,
  sizeBytes: 1024,
  scanStatus: 'Clean',
  createdAtUtc: '2026-12-02T08:00:00Z',
  scannedAtUtc: '2026-12-02T08:00:01Z',
  canDownload: true,
};

describe('CvDocumentService', () => {
  let service: CvDocumentService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(CvDocumentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('uploads using the exact multipart field name', () => {
    const file = new File(['sample'], 'cv.pdf');

    service.upload(file).subscribe();

    const request = http.expectOne(URL);

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeInstanceOf(FormData);
    expect(request.request.body.get('file')).toBeInstanceOf(File);
    expect(request.request.body.get('file').name).toBe('cv.pdf');
    expect(request.request.headers.has('Content-Type')).toBe(false);
    expect(request.request.reportProgress).toBe(true);

    request.flush(
      {
        success: true,
        code: 'scan_clean',
        message: 'CV uploaded successfully.',
        document,
      },
      { status: 201, statusText: 'Created' },
    );
  });

  it('preserves upload progress events', () => {
    let progress = 0;

    service.upload(new File(['sample'], 'cv.pdf')).subscribe((event) => {
      if (event.type === HttpEventType.UploadProgress) {
        progress = event.loaded;
      }
    });

    const request = http.expectOne(URL);

    request.event({
      type: HttpEventType.UploadProgress,
      loaded: 3,
      total: 6,
    });

    expect(progress).toBe(3);

    request.flush({
      success: true,
      code: 'scan_clean',
      message: 'Uploaded.',
      document,
    });
  });

  it('preserves a recorded but blocked upload result', () => {
    service.upload(new File(['sample'], 'cv.pdf')).subscribe((event) => {
      if (event.type === HttpEventType.Response) {
        expect(event.body?.success).toBe(true);
        expect(event.body?.document?.scanStatus).toBe('Failed');
        expect(event.body?.document?.canDownload).toBe(false);
      }
    });

    http.expectOne(URL).flush(
      {
        success: true,
        code: 'scan_failed',
        message: 'CV recorded but access is blocked.',
        document: {
          ...document,
          scanStatus: 'Failed',
          canDownload: false,
        },
      },
      { status: 201, statusText: 'Created' },
    );
  });

  it('lists own documents with default pagination', () => {
    service.list().subscribe((result) => {
      expect(result.items).toEqual([document]);
    });

    const request = http.expectOne((req) => req.url === URL);

    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('pageSize')).toBe('20');
    expect(request.request.params.has('ownerUserId')).toBe(false);

    request.flush({
      page: 1,
      pageSize: 20,
      totalCount: 1,
      items: [document],
    });
  });

  it('supports requested pagination', () => {
    service.list({ page: 2, pageSize: 10 }).subscribe();

    const request = http.expectOne((req) => req.url === URL);

    expect(request.request.params.get('page')).toBe('2');
    expect(request.request.params.get('pageSize')).toBe('10');

    request.flush({
      page: 2,
      pageSize: 10,
      totalCount: 0,
      items: [],
    });
  });

  it('loads metadata by exact document ID', () => {
    service.getDetails(ID).subscribe((result) => {
      expect(result).toEqual(document);
    });

    const request = http.expectOne(`${URL}/${ID}`);

    expect(request.request.method).toBe('GET');

    request.flush(document);
  });

  it('encodes document IDs in URL paths', () => {
    service.getDetails('test/id').subscribe();

    http.expectOne(`${URL}/test%2Fid`).flush(document);
  });

  it('requests binary download by default', () => {
    service.getContent(ID).subscribe((response) => {
      expect(response.body).toBeInstanceOf(Blob);
      expect(response.headers.get('Content-Type')).toBe(CV_CONTENT_TYPES.pdf);
    });

    const request = http.expectOne((req) => req.url === `${URL}/${ID}/content`);

    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('blob');
    expect(request.request.params.get('disposition')).toBe('attachment');

    request.flush(new Blob(['sample'], { type: CV_CONTENT_TYPES.pdf }), {
      headers: {
        'Content-Type': CV_CONTENT_TYPES.pdf,
      },
    });
  });

  it('requests explicit inline PDF content', () => {
    service.getContent(ID, 'inline').subscribe();

    const request = http.expectOne((req) => req.url === `${URL}/${ID}/content`);

    expect(request.request.params.get('disposition')).toBe('inline');

    request.flush(new Blob(['sample'], { type: CV_CONTENT_TYPES.pdf }));
  });

  it('propagates inaccessible metadata errors', () => {
    let status = 0;

    service.getDetails(ID).subscribe({
      error: (error) => {
        status = error.status;
      },
    });

    http
      .expectOne(`${URL}/${ID}`)
      .flush({ code: 'cv_not_found' }, { status: 404, statusText: 'Not Found' });

    expect(status).toBe(404);
  });

  it('propagates blocked binary access without retrying', () => {
    let status = 0;

    service.getContent(ID).subscribe({
      error: (error) => {
        status = error.status;
      },
    });

    http
      .expectOne((req) => req.url === `${URL}/${ID}/content`)
      .flush(new Blob(['{"code":"cv_access_blocked"}'], { type: 'application/json' }), {
        status: 403,
        statusText: 'Forbidden',
      });

    expect(status).toBe(403);

    http.expectNone((req) => req.url === `${URL}/${ID}/content`);
  });

  it('does not automatically retry a busy upload', () => {
    let status = 0;

    service.upload(new File(['sample'], 'cv.pdf')).subscribe({
      error: (error) => {
        status = error.status;
      },
    });

    http.expectOne(URL).flush(
      {
        success: false,
        code: 'scanner_busy',
        message: 'CV scanning is busy.',
        document: null,
      },
      { status: 503, statusText: 'Service Unavailable' },
    );

    expect(status).toBe(503);
    http.expectNone(URL);
  });
});
