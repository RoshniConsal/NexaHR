import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  effect,
  computed,
  inject,
  signal,
} from '@angular/core';

import { DatePipe, DecimalPipe } from '@angular/common';

import { HttpErrorResponse, HttpEventType } from '@angular/common/http';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { finalize, Subscription } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { CvDocumentService } from './cv-document.service';

import {
  canAccessCv,
  canPreviewCv,
  CvDisposition,
  CvDocument,
  validateCvFile,
} from './cv-document.models';

@Component({
  selector: 'app-my-cv',
  imports: [DatePipe, DecimalPipe, RouterLink],
  templateUrl: './my-cv.html',
  styleUrl: './my-cv.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyCv {
  private readonly service = inject(CvDocumentService);
  private readonly destroyRef = inject(DestroyRef);

  private listRequest?: Subscription;
  private detailsRequest?: Subscription;
  private contentRequest?: Subscription;
  private uploadRequest?: Subscription;

  private readonly sanitizer = inject(DomSanitizer);
  private readonly auth = inject(AuthService);
  private readonly initialUserId = this.auth.profile()?.userId;

  private hasCandidateSession(): boolean {
    const profile = this.auth.profile();

    return Boolean(
      this.auth.isAuthenticated() &&
      profile &&
      profile.userId === this.initialUserId &&
      profile.role === 'Candidate' &&
      profile.isActive &&
      profile.emailConfirmed,
    );
  }

  private previewObjectUrl: string | null = null;
  private readonly downloadUrls = new Map<string, number>();

  readonly contentLoading = signal(false);
  readonly contentError = signal('');
  readonly contentMessage = signal('');
  readonly previewUrl = signal<SafeResourceUrl | null>(null);

  readonly canPreviewCv = canPreviewCv;

  readonly documents = signal<CvDocument[]>([]);
  readonly loading = signal(false);
  readonly listError = signal('');

  readonly page = signal(1);
  readonly pageSize = 20;
  readonly totalCount = signal(0);

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize)));

  readonly selectedFile = signal<File | null>(null);
  readonly uploading = signal(false);
  readonly uploadProgress = signal<number | null>(null);
  readonly uploadError = signal('');
  readonly uploadMessage = signal('');
  readonly uploadWarning = signal(false);
  readonly uploadUncertain = signal(false);

  readonly selectedDocument = signal<CvDocument | null>(null);
  readonly detailsLoading = signal(false);
  readonly detailsError = signal('');

  readonly canUpload = computed(
    () => this.selectedFile() !== null && !this.uploading() && !this.uploadUncertain(),
  );

  readonly canAccessCv = canAccessCv;

  constructor() {
    const initialUserId = this.initialUserId;

    effect(() => {
      const profile = this.auth.profile();
      const authenticated = this.auth.isAuthenticated();

      if (
        !authenticated ||
        !profile ||
        profile.userId !== initialUserId ||
        profile.role !== 'Candidate' ||
        !profile.isActive ||
        !profile.emailConfirmed
      ) {
        this.listRequest?.unsubscribe();
        this.uploadRequest?.unsubscribe();
        this.uploading.set(false);
        this.selectedFile.set(null);
        this.uploadProgress.set(null);
        this.uploadError.set('');
        this.uploadMessage.set('');
        this.uploadWarning.set(false);
        this.uploadUncertain.set(false);
        this.listError.set('');
        this.closeDetails();
        this.documents.set([]);
        this.totalCount.set(0);
        this.releaseDownloads();
      }
    });

    this.destroyRef.onDestroy(() => {
      this.uploadRequest?.unsubscribe();
      this.contentRequest?.unsubscribe();
      this.closePreview();
      this.releaseDownloads();
    });

    this.load();
  }

  load(page = this.page()): void {
    if (!this.hasCandidateSession()) return;

    this.listRequest?.unsubscribe();

    this.loading.set(true);
    this.listError.set('');
    this.documents.set([]);

    this.listRequest = this.service
      .list({ page, pageSize: this.pageSize })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (result) => {
          if (!this.hasCandidateSession()) return;

          this.documents.set(result.items);
          this.page.set(result.page);
          this.totalCount.set(result.totalCount);
        },
        error: (error: unknown) => {
          this.listError.set(this.errorMessage(error, 'Unable to load CV versions.'));
        },
      });
  }

  previousPage(): void {
    if (!this.loading() && this.page() > 1) {
      this.load(this.page() - 1);
    }
  }

  nextPage(): void {
    if (!this.loading() && this.page() < this.totalPages()) {
      this.load(this.page() + 1);
    }
  }

  selectFile(event: Event): void {
    if (this.uploading() || this.uploadUncertain()) return;

    const input = event.target as HTMLInputElement;
    const file = input.files?.item(0) ?? null;

    this.selectedFile.set(null);
    this.uploadError.set('');
    this.uploadMessage.set('');
    this.uploadWarning.set(false);
    this.uploadProgress.set(null);

    if (!file) return;

    const error = validateCvFile(file);

    if (error) {
      this.uploadError.set(error);
      input.value = '';
      return;
    }

    this.selectedFile.set(file);
  }

  clearFile(input: HTMLInputElement): void {
    if (this.uploading()) return;

    input.value = '';
    this.selectedFile.set(null);
    this.uploadError.set('');
    this.uploadProgress.set(null);
  }

  upload(input: HTMLInputElement): void {
    const file = this.selectedFile();

    if (!file || !this.canUpload() || !this.hasCandidateSession()) return;

    const validation = validateCvFile(file);

    if (validation) {
      this.uploadError.set(validation);
      return;
    }

    this.uploading.set(true);
    this.uploadProgress.set(null);
    this.uploadError.set('');
    this.uploadMessage.set('');
    this.uploadWarning.set(false);

    this.uploadRequest = this.service
      .upload(file)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.uploading.set(false)),
      )
      .subscribe({
        next: (event) => {
          if (!this.hasCandidateSession()) return;

          if (event.type === HttpEventType.UploadProgress) {
            if (event.total && event.total > 0) {
              this.uploadProgress.set(
                Math.min(100, Math.round((event.loaded / event.total) * 100)),
              );
            }
            return;
          }

          if (event.type !== HttpEventType.Response) return;

          const result = event.body;

          if (!result?.success || !result.document) {
            this.uploadUncertain.set(true);
            this.uploadError.set(
              'Upload result could not be confirmed. Review your CV versions before retrying.',
            );
            this.load(1);
            return;
          }

          const document = result.document;
          const usable = canAccessCv(document);

          this.uploadWarning.set(!usable);

          this.uploadMessage.set(
            usable
              ? `CV version ${document.version} uploaded successfully.`
              : `CV version ${document.version} was recorded, but is not available for use. Scan status: ${document.scanStatus}.`,
          );

          this.selectedFile.set(null);
          input.value = '';
          this.uploadProgress.set(null);

          this.closeDetails();
          this.load(1);
        },
        error: (error: unknown) => {
          if (!this.hasCandidateSession()) return;

          const uncertain =
            !(error instanceof HttpErrorResponse) || error.status === 0 || error.status >= 500;

          this.uploadUncertain.set(uncertain);

          this.uploadError.set(
            uncertain
              ? 'Upload could not be confirmed. Review your CV versions before attempting another upload.'
              : this.errorMessage(error, 'CV upload failed.'),
          );

          if (uncertain) this.load(1);
        },
      });
  }

  acknowledgeUploadUncertainty(input: HTMLInputElement): void {
    if (
      !this.hasCandidateSession() ||
      this.uploading() ||
      this.loading() ||
      this.listError() ||
      this.page() !== 1
    )
      return;

    this.uploadUncertain.set(false);
    this.clearFile(input);
  }

  viewDetails(documentId: string): void {
    if (!this.hasCandidateSession()) return;

    this.resetContent();
    this.detailsRequest?.unsubscribe();

    this.selectedDocument.set(null);
    this.detailsError.set('');
    this.detailsLoading.set(true);

    this.detailsRequest = this.service
      .getDetails(documentId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.detailsLoading.set(false)),
      )
      .subscribe({
        next: (document) => {
          if (!this.hasCandidateSession()) return;

          if (document.documentId !== documentId) {
            this.detailsError.set('Document identity could not be verified.');
            return;
          }

          this.selectedDocument.set(document);
        },
        error: (error: unknown) => {
          this.detailsError.set(this.errorMessage(error, 'Unable to load CV details.'));
        },
      });
  }

  closeDetails(): void {
    this.resetContent();
    this.detailsRequest?.unsubscribe();
    this.selectedDocument.set(null);
    this.detailsLoading.set(false);
    this.detailsError.set('');
  }

  previewDocument(): void {
    this.requestContent('inline');
  }

  downloadDocument(): void {
    this.requestContent('attachment');
  }

  closePreview(): void {
    this.previewUrl.set(null);

    if (this.previewObjectUrl) {
      URL.revokeObjectURL(this.previewObjectUrl);
      this.previewObjectUrl = null;
    }
  }

  private releaseDownloads(): void {
    for (const [url, timer] of this.downloadUrls) {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
    }

    this.downloadUrls.clear();
  }

  private resetContent(): void {
    this.contentRequest?.unsubscribe();
    this.closePreview();
    this.contentLoading.set(false);
    this.contentError.set('');
    this.contentMessage.set('');
  }

  private requestContent(disposition: CvDisposition): void {
    const document = this.selectedDocument();
    const profile = this.auth.profile();

    if (
      !this.hasCandidateSession() ||
      !document ||
      !profile ||
      profile.role !== 'Candidate' ||
      !profile.isActive ||
      !profile.emailConfirmed ||
      !this.auth.isAuthenticated() ||
      this.contentLoading()
    )
      return;

    this.contentError.set('');
    this.contentMessage.set('');

    if (!canAccessCv(document) || (disposition === 'inline' && !canPreviewCv(document))) {
      this.contentError.set('Content access is unavailable for this CV version.');
      return;
    }

    this.closePreview();
    this.contentLoading.set(true);

    const documentId = document.documentId;
    const userId = profile.userId;

    this.contentRequest = this.service
      .getContent(documentId, disposition)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.contentLoading.set(false)),
      )
      .subscribe({
        next: (response) => {
          const currentProfile = this.auth.profile();

          if (
            this.selectedDocument()?.documentId !== documentId ||
            currentProfile?.userId !== userId ||
            currentProfile?.role !== 'Candidate' ||
            !currentProfile?.isActive ||
            !currentProfile?.emailConfirmed ||
            !this.auth.isAuthenticated()
          )
            return;

          const blob = response.body;
          const contentType = response.headers
            .get('Content-Type')
            ?.split(';')[0]
            .trim()
            .toLowerCase();

          if (
            !blob ||
            blob.size === 0 ||
            blob.size !== document.sizeBytes ||
            contentType !== document.contentType ||
            blob.type.toLowerCase() !== document.contentType
          ) {
            this.contentError.set('The returned file could not be verified.');
            return;
          }

          try {
            if (disposition === 'inline') {
              this.previewObjectUrl = URL.createObjectURL(blob);

              this.previewUrl.set(
                this.sanitizer.bypassSecurityTrustResourceUrl(this.previewObjectUrl),
              );
            } else {
              this.saveDownload(blob, document);

              this.contentMessage.set('Download requested. Check your browser downloads.');
            }
          } catch {
            this.closePreview();

            this.contentError.set('Your browser could not open the CV document.');
          }
        },
        error: (error: unknown) => {
          this.contentError.set(this.errorMessage(error, 'Unable to access CV content.'));
        },
      });
  }

  private saveDownload(blob: Blob, cv: CvDocument): void {
    const extension = cv.contentType === 'application/pdf' ? '.pdf' : '.docx';

    const safeName = cv.originalFileName
      .replace(/[^a-zA-Z0-9._ -]/g, '_')
      .replace(/^\.+/, '')
      .replace(/\.(pdf|docx)$/i, '')
      .trim()
      .slice(0, 150);

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    try {
      anchor.href = url;
      anchor.download = (safeName || `cv-version-${cv.version}`) + extension;
      anchor.rel = 'noopener';

      document.body.appendChild(anchor);
      anchor.click();
    } finally {
      anchor.remove();

      const timer = window.setTimeout(() => {
        URL.revokeObjectURL(url);
        this.downloadUrls.delete(url);
      }, 30000);

      this.downloadUrls.set(url, timer);
    }
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.uploading() || this.selectedFile() || this.uploadUncertain()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  scanLabel(status: string): string {
    switch (status) {
      case 'Clean':
        return 'Clean';
      case 'Pending':
        return 'Pending scan';
      case 'Infected':
        return 'Blocked — malware detected';
      case 'Failed':
        return 'Scan failed';
      default:
        return 'Unavailable';
    }
  }

  formatLabel(contentType: string): string {
    if (contentType === 'application/pdf') return 'PDF';

    if (contentType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      return 'DOCX';

    return 'Unknown format';
  }

  canLeave(): boolean {
    // Session expiry and sign-out must never be trapped.
    if (!this.hasCandidateSession()) return true;

    if (this.uploading()) return false;

    if (this.uploadUncertain()) {
      return window.confirm(
        'The upload result is unconfirmed. Leave this page? Review your latest CV versions before uploading again.',
      );
    }

    return !this.selectedFile() || window.confirm('Leave without uploading the selected CV?');
  }

  private errorMessage(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse)) return fallback;

    if (error.status === 401) return 'Your session has expired.';
    if (error.status === 403) return 'You do not have permission for this operation.';
    if (error.status === 404) return 'The CV document is unavailable.';
    if (error.status === 413) return 'CV must not exceed 5 MB.';
    if (error.status === 0) return 'Unable to connect to the server.';
    if (error.status >= 500) return 'The CV service is temporarily unavailable.';

    const message = error.error?.message;

    return typeof message === 'string' && message.trim() ? message : fallback;
  }
}
