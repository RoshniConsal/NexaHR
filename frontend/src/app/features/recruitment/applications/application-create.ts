import {
  Component,
  DestroyRef,
  HostListener,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, Subscription } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { PublicJobsService } from '../public-jobs/public-jobs.service';
import { PublicJobDetails } from '../public-jobs/public-jobs.models';
import { CvDocumentService } from '../cv-documents/cv-document.service';
import { CvDocument, canAccessCv } from '../cv-documents/cv-document.models';

import { ApplicationService } from './application.service';
import {
  ApplicationResponse,
  SUBMISSION_CONSENT_TEXT,
  SUBMISSION_CONSENT_VERSION,
} from './application.models';

@Component({
  selector: 'app-application-create',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './application-create.html',
  styleUrl: './application-create.scss',
})
export class ApplicationCreate {
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly jobs = inject(PublicJobsService);
  private readonly cv = inject(CvDocumentService);
  private readonly applications = inject(ApplicationService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly userId = this.auth.profile()?.userId;
  private request?: Subscription;
  private mutation?: Subscription;

  readonly jobId = signal('');
  readonly job = signal<PublicJobDetails | null>(null);
  readonly documents = signal<CvDocument[]>([]);
  readonly selectedId = signal('');
  readonly consent = signal(false);
  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly error = signal('');
  readonly uncertain = signal(false);
  readonly blocked = signal(false);
  readonly submitted = signal<ApplicationResponse | null>(null);
  readonly page = signal(1);
  readonly totalCount = signal(0);
  readonly pageSize = 20;

  readonly consentText = SUBMISSION_CONSENT_TEXT;

  readonly profile = computed(() => (this.hasSession() ? this.auth.profile() : null));

  readonly profileComplete = computed(() => {
    const p = this.profile();
    return !!(p && p.fullName.trim().length >= 2 && p.email.trim() && p.phoneNumber?.trim());
  });

  readonly selectedDocument = computed(() =>
    this.documents().find(
      (d) => d.documentId === this.selectedId() && canAccessCv(d) && !!d.scannedAtUtc,
    ),
  );

  readonly canSubmit = computed(
    () =>
      this.hasSession() &&
      this.profileComplete() &&
      !!this.job() &&
      !!this.selectedDocument() &&
      this.consent() &&
      !this.loading() &&
      !this.submitting() &&
      !this.blocked() &&
      !this.uncertain() &&
      !this.submitted(),
  );

  constructor() {
    effect(() => {
      if (!this.hasSession()) {
        this.request?.unsubscribe();
        this.mutation?.unsubscribe();
        this.job.set(null);
        this.documents.set([]);
        this.selectedId.set('');
        this.consent.set(false);
        this.submitted.set(null);
        this.submitting.set(false);
        this.loading.set(false);
        this.error.set('');
        this.uncertain.set(false);
        this.blocked.set(true);
      }
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.mutation?.unsubscribe();
      this.submitting.set(false);
      this.jobId.set(params.get('jobId') ?? '');
      this.submitted.set(null);
      this.uncertain.set(false);
      this.load();
    });

    this.destroyRef.onDestroy(() => {
      this.request?.unsubscribe();
      this.mutation?.unsubscribe();
    });
  }

  private hasSession(): boolean {
    const p = this.auth.profile();

    return !!(
      this.userId &&
      this.auth.isAuthenticated() &&
      p?.userId === this.userId &&
      p.role === 'Candidate' &&
      p.isActive &&
      p.emailConfirmed
    );
  }

  load(page = 1): void {
    if (!this.hasSession() || this.submitting() || this.submitted() || this.uncertain()) return;

    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.blocked.set(false);
    this.selectedId.set('');
    this.consent.set(false);
    this.job.set(null);
    this.documents.set([]);

    const id = this.jobId();

    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
      this.loading.set(false);
      this.error.set('Invalid job reference.');
      return;
    }

    this.request = forkJoin({
      job: this.jobs.getDetails(id),
      cvs: this.cv.list({ page, pageSize: this.pageSize }),
      existing: this.applications.list({
        vacancyId: id,
        page: 1,
        pageSize: 1,
      }),
    }).subscribe({
      next: ({ job, cvs, existing }) => {
        if (!this.hasSession() || this.jobId() !== id) return;

        this.loading.set(false);

        if (job.jobId !== id || !job.vacancyRevisionId) {
          this.error.set('Unable to verify the selected vacancy.');
          this.blocked.set(true);
          return;
        }

        this.job.set(job);
        this.documents.set(cvs.items);
        this.page.set(cvs.page);
        this.totalCount.set(cvs.totalCount);

        if (existing.totalCount > 0) {
          this.blocked.set(true);
          this.error.set('You have already applied for this vacancy.');
        }
      },
      error: (err: HttpErrorResponse) => {
        if (!this.hasSession()) return;

        this.loading.set(false);
        this.error.set(
          err.status === 404
            ? 'This vacancy is no longer available.'
            : 'Unable to verify the job or your CV records. Please reload.',
        );
      },
    });
  }

  eligible(document: CvDocument): boolean {
    return canAccessCv(document) && !!document.scannedAtUtc;
  }

  submit(): void {
    if (!this.canSubmit()) return;

    const job = this.job();
    const document = this.selectedDocument();

    if (!job || !document) return;

    this.submitting.set(true);
    this.error.set('');

    this.mutation = this.applications
      .submit({
        vacancyId: job.jobId,
        vacancyRevisionId: job.vacancyRevisionId,
        documentId: document.documentId,
        consentGranted: true,
        consentTextVersion: SUBMISSION_CONSENT_VERSION,
      })
      .subscribe({
        next: (response) => {
          if (!this.hasSession()) return;

          this.submitting.set(false);
          const result = response.application;

          if (
            !response.success ||
            !result?.applicationId ||
            result.vacancyId !== job.jobId ||
            result.vacancyRevisionId !== job.vacancyRevisionId ||
            result.documentId !== document.documentId
          ) {
            this.uncertain.set(true);
            this.error.set(
              'Submission could not be confirmed. Check your applications before trying again.',
            );
            return;
          }

          this.submitted.set(result);
          this.consent.set(false);
          this.selectedId.set('');
        },
        error: (err: HttpErrorResponse) => {
          if (!this.hasSession()) return;

          this.submitting.set(false);

          const code = err.error?.code;

          if (code === 'submission_not_enabled') {
            this.blocked.set(true);
            this.error.set('Application submission is currently unavailable.');
          } else if (code === 'duplicate_application') {
            this.blocked.set(true);
            this.error.set('You have already applied for this vacancy.');
          } else if (code === 'profile_incomplete') {
            this.blocked.set(true);
            this.error.set('Complete your contact details before applying.');
          } else if (err.status === 404 || err.status === 409) {
            this.blocked.set(true);
            this.error.set('The application information has changed. Reload before continuing.');
          } else if (code === 'cv_unavailable') {
            this.blocked.set(true);
            this.error.set('The selected CV is no longer eligible. Reload your CV records.');
          } else if (err.status === 0 || err.status >= 500) {
            this.uncertain.set(true);
            this.error.set(
              'Submission could not be confirmed. Check your applications before retrying.',
            );
          } else {
            this.error.set('The application was not accepted. Review your information.');
          }
        },
      });
  }

  canLeave(): boolean {
    if (!this.hasSession() || this.submitted()) return true;
    if (this.submitting()) return false;

    if (this.uncertain()) {
      return window.confirm(
        'Submission is unconfirmed. Check your applications before retrying. Leave this page?',
      );
    }

    if (this.selectedId() || this.consent()) {
      return window.confirm('Discard this unfinished application?');
    }

    return true;
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (
      this.hasSession() &&
      !this.submitted() &&
      (this.submitting() || this.uncertain() || this.selectedId() || this.consent())
    ) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
