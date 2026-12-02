export const MAX_CV_FILE_SIZE = 5 * 1024 * 1024;

export const CV_CONTENT_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
} as const;

export type CvContentType = (typeof CV_CONTENT_TYPES)[keyof typeof CV_CONTENT_TYPES];

export const CV_SCAN_STATUSES = ['Pending', 'Clean', 'Infected', 'Failed'] as const;

export type CvScanStatus = (typeof CV_SCAN_STATUSES)[number];

export type CvDisposition = 'inline' | 'attachment';

export interface CvDocument {
  documentId: string;
  version: number;
  originalFileName: string;
  contentType: string;
  sizeBytes: number;
  scanStatus: string;
  createdAtUtc: string;
  scannedAtUtc: string | null;
  canDownload: boolean;
}

export interface CvDocumentQuery {
  page?: number;
  pageSize?: number;
}

export interface CvDocumentListResponse {
  page: number;
  pageSize: number;
  totalCount: number;
  items: CvDocument[];
}

export interface CvDocumentOperationResponse {
  success: boolean;
  code: string;
  message: string;
  document: CvDocument | null;
}

export function validateCvFile(file: File): string | null {
  if (file.size === 0) {
    return 'The selected file is empty.';
  }

  if (file.size > MAX_CV_FILE_SIZE) {
    return 'CV must not exceed 5 MB.';
  }

  const extension = file.name.split('.').pop()?.toLowerCase();

  if (!file.name.includes('.') || (extension !== 'pdf' && extension !== 'docx')) {
    return 'Select a PDF or DOCX document.';
  }

  return null;
}

export function canAccessCv(document: CvDocument): boolean {
  return (
    document.scanStatus === 'Clean' &&
    document.canDownload === true &&
    (document.contentType === CV_CONTENT_TYPES.pdf ||
      document.contentType === CV_CONTENT_TYPES.docx)
  );
}

export function canPreviewCv(document: CvDocument): boolean {
  return canAccessCv(document) && document.contentType === CV_CONTENT_TYPES.pdf;
}
