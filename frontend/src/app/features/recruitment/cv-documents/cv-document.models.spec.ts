import { describe, expect, it } from 'vitest';

import {
  canAccessCv,
  canPreviewCv,
  CV_CONTENT_TYPES,
  CvDocument,
  MAX_CV_FILE_SIZE,
  validateCvFile,
} from './cv-document.models';

const document: CvDocument = {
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

describe('CV file validation', () => {
  it('accepts PDF files', () => {
    expect(validateCvFile(new File(['sample'], 'cv.pdf'))).toBeNull();
  });

  it('accepts DOCX files', () => {
    expect(validateCvFile(new File(['sample'], 'cv.docx'))).toBeNull();
  });

  it('accepts uppercase extensions', () => {
    expect(validateCvFile(new File(['sample'], 'CV.PDF'))).toBeNull();
  });

  it('rejects empty files', () => {
    expect(validateCvFile(new File([], 'cv.pdf'))).not.toBeNull();
  });

  it('accepts the exact maximum size', () => {
    expect(validateCvFile(new File([new Uint8Array(MAX_CV_FILE_SIZE)], 'cv.pdf'))).toBeNull();
  });

  it('rejects oversized files', () => {
    expect(
      validateCvFile(new File([new Uint8Array(MAX_CV_FILE_SIZE + 1)], 'cv.pdf')),
    ).not.toBeNull();
  });

  it.each(['cv.txt', 'cv.doc', 'cv.exe', 'pdf', 'cv.pdf.exe'])(
    'rejects unsupported filename %s',
    (name) => {
      expect(validateCvFile(new File(['sample'], name))).not.toBeNull();
    },
  );
});

describe('CV content eligibility', () => {
  it('allows a clean PDF with download permission', () => {
    expect(canAccessCv(document)).toBe(true);
    expect(canPreviewCv(document)).toBe(true);
  });

  it('allows clean DOCX download but not inline preview', () => {
    const docx = {
      ...document,
      contentType: CV_CONTENT_TYPES.docx,
    };

    expect(canAccessCv(docx)).toBe(true);
    expect(canPreviewCv(docx)).toBe(false);
  });

  it.each(['Pending', 'Infected', 'Failed', 'Unknown'])(
    'blocks %s even if canDownload is true',
    (scanStatus) => {
      const blocked = { ...document, scanStatus };

      expect(canAccessCv(blocked)).toBe(false);
      expect(canPreviewCv(blocked)).toBe(false);
    },
  );

  it('blocks clean content without download permission', () => {
    expect(canAccessCv({ ...document, canDownload: false })).toBe(false);
  });

  it('blocks unexpected content types', () => {
    expect(
      canAccessCv({
        ...document,
        contentType: 'text/html',
      }),
    ).toBe(false);
  });
});
