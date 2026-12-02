import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HostListener } from '@angular/core';
import {
  HrTransitionTarget,
  allowedHrTargets,
  requiresTransitionReason,
  requiresConfirmedReview,
  validTransitionReason,
  validApplicationRowVersion,
} from './hr-stage-transition.rules';
import { HttpErrorResponse } from '@angular/common/http';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { finalize } from 'rxjs';

import { CvDocumentService } from '../cv-documents/cv-document.service';
import {
  CV_CONTENT_TYPES,
  MAX_CV_FILE_SIZE,
  CvDisposition,
} from '../cv-documents/cv-document.models';
import { Component, effect, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin, Subscription } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';

import { ApplicationDetails, ApplicationTimelineResponse } from './application.models';

import { ApplicationService } from './application.service';

import { applicationStageLabel, applicationStageTone } from './application-stages';

@Component({
  selector: 'app-hr-application-details',
  standalone: true,
  imports: [DatePipe, RouterLink, FormsModule],
  templateUrl: './hr-application-details.html',
  styleUrl: './hr-application-details.scss',
})
export class HrApplicationDetails implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly service = inject(ApplicationService);
  private readonly route = inject(ActivatedRoute);
  private readonly cvService = inject(CvDocumentService);
  private readonly sanitizer = inject(DomSanitizer);

  private transitionRequest?: Subscription;

  readonly saving = signal(false);
  readonly transitionTarget = signal<HrTransitionTarget | null>(null);
  readonly transitionReason = signal('');
  readonly transitionConfirmed = signal(false);
  readonly transitionError = signal('');
  readonly transitionMessage = signal('');
  readonly reloadRequired = signal(false);

  private contentRequest?: Subscription;
  private previewObjectUrl: string | null = null;
  private readonly downloadUrls = new Map<string, number>();

  readonly contentLoading = signal(false);
  readonly contentError = signal('');
  readonly contentMessage = signal('');
  readonly previewUrl = signal<SafeResourceUrl | null>(null);

  private readonly initialUserId = this.auth.profile()?.userId;

  private routeRequest?: Subscription;
  private detailsRequest?: Subscription;

  readonly applicationId = signal('');

  readonly application = signal<ApplicationDetails | null>(null);

  readonly timeline = signal<ApplicationTimelineResponse | null>(null);

  readonly loading = signal(false);
  readonly error = signal('');

  readonly stageLabel = applicationStageLabel;
  readonly stageTone = applicationStageTone;

  constructor() {
    effect(() => {
      if (!this.hasSession()) {
        this.transitionRequest?.unsubscribe();
        this.saving.set(false);
        this.reloadRequired.set(false);
        this.transitionError.set('');
        this.transitionMessage.set('');
        this.resetTransitionInputs();
        this.resetContent();
        this.detailsRequest?.unsubscribe();

        this.application.set(null);
        this.timeline.set(null);
        this.loading.set(false);
        this.error.set('');
      }
    });
  }

  hasSession(): boolean {
    const profile = this.auth.profile();

    return Boolean(
      this.initialUserId &&
      this.auth.isAuthenticated() &&
      profile?.userId === this.initialUserId &&
      profile.role === 'HRManager' &&
      profile.isActive &&
      profile.emailConfirmed,
    );
  }

  ngOnInit(): void {
    this.routeRequest = this.route.paramMap.subscribe((params) => {
      this.applicationId.set(params.get('applicationId') ?? '');
      this.load();
    });
  }

  ngOnDestroy(): void {
    this.transitionRequest?.unsubscribe();
    this.resetContent();
    this.routeRequest?.unsubscribe();
    this.detailsRequest?.unsubscribe();
  }

  load(): void {
    if (this.saving()) return;

    this.resetTransitionInputs();
    this.transitionError.set('');
    this.resetContent();
    this.detailsRequest?.unsubscribe();

    this.application.set(null);
    this.timeline.set(null);
    this.error.set('');
    this.loading.set(false);

    if (!this.hasSession()) return;

    const id = this.applicationId();

    if (!this.isGuid(id)) {
      this.error.set('Application not found.');
      return;
    }

    this.loading.set(true);

    this.detailsRequest = forkJoin({
      application: this.service.getDetails(id),
      timeline: this.service.getTimeline(id),
    }).subscribe({
      next: ({ application, timeline }) => {
        if (!this.hasSession() || this.applicationId() !== id) return;

        this.loading.set(false);

        if (
          !application ||
          !timeline ||
          application.applicationId !== id ||
          timeline.applicationId !== id ||
          !this.isGuid(application.candidateUserId ?? '') ||
          !this.isGuid(application.documentId) ||
          !this.isGuid(application.vacancyId) ||
          !this.isGuid(application.vacancyRevisionId) ||
          application.stage !== timeline.currentStage ||
          !Array.isArray(timeline.events)
        ) {
          this.error.set(
            'Application details could not be verified. Refresh to retrieve the latest record.',
          );

          return;
        }

        this.application.set(application);
        this.timeline.set(timeline);
        this.reloadRequired.set(false);
      },
      error: (error: HttpErrorResponse) => {
        if (!this.hasSession() || this.applicationId() !== id) return;

        this.loading.set(false);

        this.error.set(
          error.status === 403 || error.status === 404
            ? 'Application not found or access is unavailable.'
            : 'Unable to retrieve application details. Please try again.',
        );
      },
    });
  }

  canAccessSubmittedCv(): boolean {
    const item = this.application();
    const history = this.timeline();

    return Boolean(
      this.hasSession() &&
      !this.loading() &&
      !this.saving() &&
      !this.error() &&
      item &&
      history &&
      item.applicationId === this.applicationId() &&
      history.applicationId === item.applicationId &&
      history.currentStage === item.stage &&
      this.isGuid(item.documentId),
    );
  }

  openSubmittedCv(): void {
    this.requestContent('inline');
  }

  downloadSubmittedCv(): void {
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
    this.releaseDownloads();

    this.contentLoading.set(false);
    this.contentError.set('');
    this.contentMessage.set('');
  }

  private isCurrentContent(applicationId: string, documentId: string): boolean {
    const current = this.application();

    return Boolean(
      this.canAccessSubmittedCv() &&
      current?.applicationId === applicationId &&
      current.documentId === documentId,
    );
  }

  private requestContent(disposition: CvDisposition): void {
    const item = this.application();

    if (!item || !this.canAccessSubmittedCv() || this.contentLoading()) return;

    this.closePreview();
    this.contentError.set('');
    this.contentMessage.set('');
    this.contentLoading.set(true);

    const applicationId = item.applicationId;
    const documentId = item.documentId;

    this.contentRequest = this.cvService
      .getContent(documentId, disposition)
      .pipe(finalize(() => this.contentLoading.set(false)))
      .subscribe({
        next: (response) => {
          if (!this.isCurrentContent(applicationId, documentId)) {
            return;
          }

          const blob = response.body;

          const contentType = response.headers
            .get('Content-Type')
            ?.split(';')[0]
            .trim()
            .toLowerCase();

          const actualDisposition = response.headers
            .get('Content-Disposition')
            ?.split(';')[0]
            .trim()
            .toLowerCase();

          const isPdf = contentType === CV_CONTENT_TYPES.pdf;
          const isDocx = contentType === CV_CONTENT_TYPES.docx;

          const expectedDisposition = disposition === 'inline' && isPdf ? 'inline' : 'attachment';

          if (
            response.status !== 200 ||
            !blob ||
            blob.size === 0 ||
            blob.size > MAX_CV_FILE_SIZE ||
            (!isPdf && !isDocx) ||
            blob.type.toLowerCase() !== contentType ||
            actualDisposition !== expectedDisposition
          ) {
            this.contentError.set('The returned CV content could not be verified.');
            return;
          }

          try {
            if (disposition === 'inline' && isPdf) {
              this.previewObjectUrl = URL.createObjectURL(blob);

              this.previewUrl.set(
                this.sanitizer.bypassSecurityTrustResourceUrl(this.previewObjectUrl),
              );
            } else {
              this.saveDownload(blob, documentId, isPdf ? '.pdf' : '.docx');

              this.contentMessage.set(
                isDocx && disposition === 'inline'
                  ? 'DOCX preview is unavailable. Download requested. Check your browser downloads.'
                  : 'Download requested. Check your browser downloads.',
              );
            }
          } catch {
            this.closePreview();

            this.contentError.set('Your browser could not open the CV document.');
          }
        },

        error: (error: unknown) => {
          if (!this.isCurrentContent(applicationId, documentId)) {
            return;
          }

          this.contentError.set(this.contentErrorMessage(error));
        },
      });
  }

  private saveDownload(blob: Blob, documentId: string, extension: '.pdf' | '.docx'): void {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');

    try {
      anchor.href = url;
      anchor.download = `submitted-cv-${documentId}${extension}`;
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

  private contentErrorMessage(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return 'Unable to access the submitted CV.';
    }

    switch (error.status) {
      case 0:
        return 'Unable to connect to the server.';
      case 401:
        return 'Your session has expired.';
      case 403:
        return 'CV access is blocked or permission is unavailable.';
      case 404:
        return 'The submitted CV is unavailable.';
      case 503:
        return 'CV content is temporarily unavailable.';
      default:
        return 'Unable to access the submitted CV. Please try again.';
    }
  }

  allowedTargets(): readonly HrTransitionTarget[] {
    return allowedHrTargets(this.application()?.stage ?? '');
  }

  transitionReady(): boolean {
    const item = this.application();
    const history = this.timeline();

    return Boolean(
      this.hasSession() &&
      !this.loading() &&
      !this.saving() &&
      !this.contentLoading() &&
      !this.error() &&
      !this.reloadRequired() &&
      item &&
      history &&
      item.applicationId === this.applicationId() &&
      history.applicationId === item.applicationId &&
      history.currentStage === item.stage &&
      validApplicationRowVersion(item.rowVersion),
    );
  }

  reasonRequired(): boolean {
    const target = this.transitionTarget();

    return target !== null && requiresTransitionReason(this.application()?.stage ?? '', target);
  }

  reviewRequired(): boolean {
    const target = this.transitionTarget();

    return target !== null && requiresConfirmedReview(this.application()?.stage ?? '', target);
  }

  isOfferReturn(): boolean {
    return (
      this.transitionTarget() === 'UnderReview' &&
      ['OfferSent', 'OfferDeclined'].includes(this.application()?.stage ?? '')
    );
  }

  selectTransition(target: HrTransitionTarget): void {
    if (!this.transitionReady() || !this.allowedTargets().includes(target)) {
      return;
    }

    this.resetTransitionInputs();
    this.transitionError.set('');
    this.transitionMessage.set('');
    this.transitionTarget.set(target);
  }

  cancelTransition(): void {
    if (this.saving()) return;
    this.resetTransitionInputs();
  }

  private resetTransitionInputs(): void {
    this.transitionTarget.set(null);
    this.transitionReason.set('');
    this.transitionConfirmed.set(false);
  }

  canSubmitTransition(): boolean {
    const target = this.transitionTarget();

    return (
      this.transitionReady() &&
      target !== null &&
      this.allowedTargets().includes(target) &&
      this.transitionConfirmed() &&
      validTransitionReason(this.transitionReason(), this.reasonRequired())
    );
  }

  submitTransition(): void {
    const item = this.application();
    const target = this.transitionTarget();

    if (!item || !target || !item.rowVersion || !this.canSubmitTransition()) {
      return;
    }

    const id = item.applicationId;
    const previousStage = item.stage;
    const expectedVersion = item.rowVersion;

    this.resetContent();
    this.saving.set(true);
    this.transitionError.set('');
    this.transitionMessage.set('');

    this.transitionRequest = this.service
      .transitionStage(id, {
        targetStage: target,
        reason: this.transitionReason().trim() || null,
        rowVersion: expectedVersion,
      })
      .subscribe({
        next: (response) => {
          if (!this.hasSession() || this.applicationId() !== id) return;

          this.saving.set(false);

          if (
            !response ||
            response.applicationId !== id ||
            response.previousStage !== previousStage ||
            response.currentStage !== target ||
            !this.isGuid(response.eventId) ||
            !Number.isFinite(Date.parse(response.atUtc)) ||
            !validApplicationRowVersion(response.rowVersion) ||
            response.rowVersion === expectedVersion
          ) {
            this.reloadRequired.set(true);
            this.resetTransitionInputs();
            this.transitionError.set(
              'The transition result could not be verified. Refresh before continuing.',
            );
            return;
          }

          this.transitionMessage.set('Stage transition recorded successfully.');

          this.load();
        },

        error: (error: unknown) => {
          if (!this.hasSession() || this.applicationId() !== id) return;

          this.saving.set(false);
          this.transitionConfirmed.set(false);

          const http = error instanceof HttpErrorResponse ? error : null;

          const code = http?.error?.code;

          if (
            !http ||
            http.status === 0 ||
            http.status === 401 ||
            http.status === 403 ||
            http.status === 404 ||
            http.status === 409 ||
            http.status >= 500
          ) {
            this.reloadRequired.set(true);
          }

          switch (code) {
            case 'confirmed_cv_review_required':
              this.transitionError.set(
                'Confirm the latest CV review before continuing. Refresh after completing the review.',
              );
              break;

            case 'cv_review_revision_not_approved':
              this.transitionError.set(
                'Approved vacancy criteria are required. Refresh after resolving the review criteria.',
              );
              break;

            case 'application_conflict':
              this.transitionError.set('This application has changed. Refresh before continuing.');
              break;

            case 'invalid_stage_transition':
              this.transitionError.set(
                'This transition is not currently permitted. Check the application and offer history, then refresh.',
              );
              break;

            case 'stage_transition_reason_required':
              this.transitionError.set('A transition reason is required.');
              break;

            case 'invalid_stage_transition_request':
              this.transitionError.set(
                'The transition request is invalid. Check the reason and current stage.',
              );
              break;

            case 'cv_review_document_not_available':
              this.transitionError.set(
                'The reviewed CV is unavailable. Resolve the document issue and refresh.',
              );
              break;

            default:
              this.transitionError.set(
                this.reloadRequired()
                  ? 'The transition could not be confirmed. Refresh before attempting another change.'
                  : 'Unable to change the application stage. Check the request.',
              );
          }
        },
      });
  }

  canLeave(): boolean {
    if (!this.hasSession()) return true;
    if (this.saving()) return false;

    if (this.reloadRequired()) {
      return window.confirm(
        'The application must be refreshed before another stage change. Leave this page?',
      );
    }

    if (this.transitionTarget()) {
      return window.confirm('Discard the unsubmitted stage transition?');
    }

    return true;
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasSession() && (this.saving() || this.reloadRequired() || this.transitionTarget())) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  private isGuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  }
}
