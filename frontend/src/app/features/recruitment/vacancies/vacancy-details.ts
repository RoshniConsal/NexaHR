import { FormsModule } from '@angular/forms';
import type { Observable } from 'rxjs';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { EMPLOYMENT_TYPE_LABELS } from '../public-jobs/public-jobs.models';

import {
  INTERVIEW_CRITERION_KIND,
  interviewCriteria,
  revisionToken,
  type VacancyDetails as VacancyRecord,
  type VacancyRevisionHistory,
} from './vacancy.models';

import { VacancyService } from './vacancy.service';

@Component({
  selector: 'app-vacancy-details',
  imports: [DatePipe, RouterLink, FormsModule],
  templateUrl: './vacancy-details.html',
  styleUrl: './vacancy-details.scss',
})
export class VacancyDetails {
  private readonly api = inject(VacancyService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  private request?: Subscription;

  readonly vacancyId = this.route.snapshot.paramMap.get('vacancyId') ?? '';

  readonly vacancy = signal<VacancyRecord | null>(null);
  readonly history = signal<VacancyRevisionHistory | null>(null);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly actionError = signal('');
  readonly success = signal('');
  readonly stale = signal(false);
  readonly confirming = signal(false);

  readonly interviewCriteria = interviewCriteria;
  readonly otherCriteria = (criteria: VacancyRecord['criteria']) =>
    criteria.filter((criterion) => criterion.kind !== INTERVIEW_CRITERION_KIND);

  readonly employmentLabels = EMPLOYMENT_TYPE_LABELS;

  readonly isHr = computed(() => this.auth.profile()?.role === 'HRManager');

  openLifecycleAction(action: 'approve' | 'reject' | 'publish' | 'close'): void {
    if (this.lifecycleAction() || !this.isLifecycleActionAllowed(action)) {
      return;
    }

    this.actionError.set('');
    this.success.set('');
    this.lifecycleComment.set('');
    this.lifecycleAction.set(action);
  }

  cancelLifecycleAction(): void {
    if (this.saving()) {
      return;
    }

    this.lifecycleAction.set(null);
    this.lifecycleComment.set('');
    this.actionError.set('');
  }

  private isLifecycleActionAllowed(action: 'approve' | 'reject' | 'publish' | 'close'): boolean {
    switch (action) {
      case 'approve':
      case 'reject':
        return this.canDecide();
      case 'publish':
        return this.canPublish();
      case 'close':
        return this.canClose();
    }
  }

  confirmLifecycleAction(): void {
    const action = this.lifecycleAction();
    const item = this.vacancy();

    if (!action || !item || !this.isLifecycleActionAllowed(action)) {
      return;
    }

    const comment = this.lifecycleComment().trim();

    this.actionError.set('');

    if ((action === 'reject' || action === 'close') && !comment) {
      this.actionError.set(
        action === 'reject' ? 'A rejection reason is required.' : 'A closure reason is required.',
      );
      return;
    }

    if (comment.length > 2000) {
      this.actionError.set('The reason or comment cannot exceed 2000 characters.');
      return;
    }

    const token = revisionToken(item);

    let request$: Observable<{
      success: boolean;
      message: string;
      vacancy: unknown;
    }>;

    switch (action) {
      case 'approve':
      case 'reject':
        request$ = this.api.decide(item.vacancyId, {
          ...token,
          decision: action === 'approve' ? 'Approved' : 'Rejected',
          comment: comment || null,
        });
        break;

      case 'publish':
        request$ = this.api.publish(item.vacancyId, token);
        break;

      case 'close':
        request$ = this.api.close(item.vacancyId, {
          ...token,
          closureReason: comment,
        });
        break;
    }

    this.saving.set(true);
    this.success.set('');

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        this.saving.set(false);

        if (!response.success || !response.vacancy) {
          this.stale.set(true);
          this.lifecycleAction.set(null);
          this.actionError.set(
            response.message || 'The operation could not be confirmed. Reload the vacancy.',
          );
          return;
        }

        const messages = {
          approve: 'Vacancy revision approved successfully.',
          reject: 'Vacancy revision rejected successfully.',
          publish: 'Vacancy published successfully.',
          close: 'Vacancy closed successfully.',
        };

        this.lifecycleAction.set(null);
        this.lifecycleComment.set('');
        this.success.set(messages[action]);

        this.load();
      },

      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.lifecycleAction.set(null);
        this.handleActionError(error);
      },
    });
  }

  readonly lifecycleAction = signal<'approve' | 'reject' | 'publish' | 'close' | null>(null);

  readonly lifecycleComment = signal('');

  readonly lifecycleLabels = {
    approve: 'Approve revision',
    reject: 'Reject revision',
    publish: 'Publish vacancy',
    close: 'Close vacancy',
  } as const;

  readonly isCeo = computed(() => this.auth.profile()?.role === 'CEO');

  readonly lifecycleReady = computed(() => {
    const item = this.vacancy();
    const history = this.history();

    if (!item || !history || this.loading() || this.saving() || this.stale() || this.confirming()) {
      return false;
    }

    const current = history.revisions.find(
      (revision) => revision.vacancyRevisionId === item.vacancyRevisionId,
    );

    return (
      !!current &&
      current.isCurrent &&
      current.isSubmitted &&
      history.currentRevisionId === item.vacancyRevisionId &&
      history.vacancyStatus === item.status &&
      current.rowVersion === item.revisionRowVersion
    );
  });

  readonly canDecide = computed(
    () => this.isCeo() && this.lifecycleReady() && this.vacancy()?.status === 'PendingApproval',
  );

  readonly canPublish = computed(() => {
    const item = this.vacancy();

    return (
      this.isHr() &&
      this.lifecycleReady() &&
      item?.status === 'Approved' &&
      item.decision?.decision === 'Approved' &&
      item.decision.vacancyRevisionId === item.vacancyRevisionId
    );
  });

  readonly canClose = computed(() => {
    const item = this.vacancy();

    return (
      this.isHr() &&
      this.lifecycleReady() &&
      item?.status === 'Published' &&
      item.publishedRevisionId === item.vacancyRevisionId
    );
  });

  readonly canEdit = computed(() => {
    const item = this.vacancy();
    const current = this.history()?.revisions.find((revision) => revision.isCurrent);

    if (!item || !current) {
      return false;
    }

    if ((item.status === 'Draft' || item.status === 'Paused') && current.isSubmitted) {
      return false;
    }

    return (
      this.isHr() &&
      !!item &&
      !this.stale() &&
      !this.loading() &&
      !this.saving() &&
      !this.confirming() &&
      !this.lifecycleAction() &&
      item.status !== 'PendingApproval' &&
      item.status !== 'Closed'
    );
  });

  readonly canSubmit = computed(() => {
    if (this.lifecycleAction()) {
      return false;
    }

    const vacancy = this.vacancy();
    const history = this.history();

    if (!this.isHr() || !vacancy || !history || this.stale() || this.loading() || this.saving()) {
      return false;
    }

    const current = history.revisions.find(
      (item) => item.isCurrent && item.vacancyRevisionId === vacancy.vacancyRevisionId,
    );

    return (
      (vacancy.status === 'Draft' || vacancy.status === 'Paused') &&
      !!current &&
      !current.isSubmitted &&
      history.currentRevisionId === vacancy.vacancyRevisionId &&
      history.vacancyStatus === vacancy.status &&
      current.rowVersion === vacancy.revisionRowVersion
    );
  });

  constructor() {
    this.load();
  }

  load(): void {
    if (this.saving()) return;

    this.request?.unsubscribe();

    this.loading.set(true);
    this.error.set('');
    this.actionError.set('');
    this.confirming.set(false);
    this.lifecycleAction.set(null);
    this.lifecycleComment.set('');
    this.vacancy.set(null);
    this.history.set(null);
    this.stale.set(false);

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(this.vacancyId)) {
      this.loading.set(false);
      this.error.set('Invalid vacancy identifier.');
      return;
    }

    this.request = forkJoin({
      vacancy: this.api.getDetails(this.vacancyId),
      history: this.api.getRevisions(this.vacancyId),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ vacancy, history }) => {
          this.vacancy.set(vacancy);
          this.history.set(history);

          const current = history.revisions.find((item) => item.isCurrent);

          this.stale.set(
            vacancy.vacancyId !== this.vacancyId ||
              history.vacancyId !== vacancy.vacancyId ||
              current?.vacancyRevisionId !== vacancy.vacancyRevisionId ||
              history.currentRevision !== vacancy.revision ||
              history.currentRevisionId !== vacancy.vacancyRevisionId ||
              history.vacancyStatus !== vacancy.status ||
              current?.rowVersion !== vacancy.revisionRowVersion,
          );

          this.loading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.loading.set(false);

          this.error.set(
            error.status === 404
              ? 'Vacancy not found.'
              : error.status === 403
                ? 'You do not have permission to view this vacancy.'
                : 'Unable to load vacancy details. Please try again.',
          );
        },
      });
  }

  canLeave(): boolean {
    return !this.saving();
  }

  requestSubmission(): void {
    if (!this.canSubmit()) return;

    this.actionError.set('');
    this.success.set('');
    this.confirming.set(true);
  }

  cancelSubmission(): void {
    if (!this.saving()) this.confirming.set(false);
  }

  submit(): void {
    const vacancy = this.vacancy();

    if (!vacancy || !this.confirming() || !this.canSubmit()) {
      return;
    }

    this.saving.set(true);
    this.actionError.set('');
    this.success.set('');

    this.api
      .submit(vacancy.vacancyId, revisionToken(vacancy))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.saving.set(false);
          this.confirming.set(false);

          if (!response.success || !response.vacancy) {
            this.actionError.set(response.message || 'Submission failed.');
            this.stale.set(true);
            return;
          }

          this.success.set('Vacancy submitted for CEO approval.');

          this.load();
        },
        error: (error: HttpErrorResponse) => {
          this.saving.set(false);
          this.confirming.set(false);
          this.handleActionError(error);
        },
      });
  }

  private handleActionError(error: HttpErrorResponse): void {
    if (error.status === 400) {
      const message = error.error?.message;
      this.actionError.set(
        typeof message === 'string' && message.trim()
          ? message
          : 'Review the vacancy and the information entered before trying again.',
      );
      return;
    }

    this.stale.set(true);
    this.actionError.set(
      error.status === 409
        ? 'The vacancy has changed. Reload the latest revision before continuing.'
        : error.status === 403
          ? 'You do not have permission to perform this action.'
          : 'The operation could not be confirmed. Reload before retrying.',
    );
  }

  statusLabel(value: string): string {
    return value === 'PendingApproval' ? 'Pending approval' : value;
  }
}
