import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, Observable, Subject, catchError, concat, distinctUntilChanged, finalize, ignoreElements, map, of, startWith, switchMap, tap, timer } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { InterviewApiService } from './interview-api.service';
import { getInterviewApplication } from './interview-application';
import { InterviewFeedbackForm, validRating, validRecommendation } from './interview-feedback-form';
import { InterviewHistory } from './interview-history';
import { InterviewScheduleForm, InterviewScheduleSubmission } from './interview-schedule-form';
import { InterviewDetailsResponse, InterviewOperationResult, SaveInterviewFeedbackRequest } from './interview.models';
import { colomboDate, colomboTime, guid, httpsMeetingUrl, interviewMutationError, interviewView } from './interview-view';

type InterviewAction = 'reschedule' | 'cancel' | 'feedback' | 'complete';

@Component({
  selector: 'app-interview-details',
  imports: [RouterLink, ReactiveFormsModule, InterviewScheduleForm, InterviewFeedbackForm, InterviewHistory],
  templateUrl: './interview-details.html',
  styleUrl: './interview-screens.scss',
})
export class InterviewDetails {
  private readonly api = inject(InterviewApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly profile = inject(AuthService).profile;
  private readonly refresh = new Subject<void>();
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly applicationStage = signal<string | null>(null);
  readonly eligibilityUnavailable = signal(false);

  readonly action = signal<InterviewAction | null>(null);
  readonly historyOpen = signal(false);
  readonly submitting = signal(false);
  readonly failure = signal<{ message: string; conflict: boolean } | null>(null);
  readonly validation = signal('');
  readonly success = signal('');
  readonly cancellation = inject(FormBuilder).nonNullable.group({ reason: '', confirmed: false });
  readonly completion = inject(FormBuilder).nonNullable.group({ confirmed: false });

  readonly date = colomboDate;
  readonly time = colomboTime;
  readonly view = toSignal(this.route.paramMap.pipe(
    map((params) => guid(params.get('interviewId'))),
    distinctUntilChanged(),
    tap(() => {
      this.success.set(this.router.currentNavigation()?.extras.state?.['interviewScheduled'] === true
        ? 'Interview scheduled.' : '');
      this.action.set(null);
      this.failure.set(null);
      this.validation.set('');
      this.cancellation.reset();
      this.completion.reset();
      this.historyOpen.set(false);
    }),
    switchMap((id) => id
      ? this.refresh.pipe(startWith(undefined), switchMap(() => this.load(id)))
      : of({ state: 'error' as const, message: 'Interview not found.' })),
  ), { initialValue: { state: 'loading' } });

  readonly hr = computed(() => {
    const view = this.view();
    return this.profile()?.role === 'HRManager' && view.state === 'ready' ? view.data.hrDetails : null;
  });

  readonly meetingUrl = computed(() => {
    const view = this.view();
    if (view.state !== 'ready' || view.data.schedule.mode !== 'Online') return null;
    return httpsMeetingUrl(view.data.schedule.location);
  });

  readonly canCancel = computed(() => {
    const view = this.view();
    return !!this.hr()?.rowVersion && view.state === 'ready' &&
      view.data.schedule.status === 'Scheduled' && this.applicationStage() === 'Interview';
  });
  readonly canReschedule = computed(() => this.canCancel() && this.hr()?.currentFeedbackVersion === 0);
  private readonly now = toSignal(timer(1000, 1000).pipe(map(() => Date.now())), { initialValue: Date.now() });
  private readonly evaluationEligible = computed(() => {
    const view = this.view();
    const hr = this.hr();
    if (!this.canCancel() || !hr || view.state !== 'ready') return false;

    const starts = Date.parse(view.data.schedule.startsAtUtc);
    const ends = Date.parse(view.data.schedule.endsAtUtc);
    const now = this.now();
    const criteria = hr.criteria.map((criterion) => guid(criterion.vacancyCriterionId)?.toLowerCase());
    return starts < ends && ends <= now && Date.parse(view.data.createdAtUtc) <= now &&
      criteria.length >= 1 && criteria.length <= 100 &&
      criteria.every(Boolean) && new Set(criteria).size === criteria.length;
  });
  readonly canAssess = computed(() => {
    const hr = this.hr();
    return this.evaluationEligible() && !!hr && hr.currentFeedbackVersion < 2147483647;
  });
  readonly canComplete = computed(() => {
    const hr = this.hr();
    const feedback = hr?.currentFeedback;
    const view = this.view();
    if (!this.evaluationEligible() || view.state !== 'ready' || !hr || !feedback || hr.currentFeedbackVersion < 1 ||
        feedback.version !== hr.currentFeedbackVersion || !validRecommendation(feedback.recommendation) ||
        !feedback.summary.trim() || feedback.ratings.length !== hr.criteria.length) return false;
    const recorded = Date.parse(feedback.createdAtUtc);
    if (!(recorded >= Date.parse(view.data.schedule.endsAtUtc) && recorded <= this.now())) return false;

    const ratings = new Map(feedback.ratings.map((rating) => [rating.vacancyCriterionId, rating]));
    return hr.criteria.every((criterion) => {
      const rating = ratings.get(criterion.vacancyCriterionId);
      return !!rating && rating.criterionLabel === criterion.label && validRating(rating.rating) &&
        !!rating.evidenceComment.trim();
    });
  });

  reload(): void {
    if (this.submitting()) return;
    this.failure.set(null);
    this.selectAction(null);
    this.refresh.next();
  }

  selectAction(action: InterviewAction | null): void {
    if (this.submitting() || this.failure()?.conflict) return;
    this.failure.set(null);
    this.validation.set('');
    this.cancellation.reset();
    this.completion.reset();
    this.action.set(action);
  }

  reschedule({ fields, reason }: InterviewScheduleSubmission): void {
    const view = this.view();
    const hr = this.hr();
    if (!this.canReschedule() || !hr || view.state !== 'ready' || this.action() !== 'reschedule' ||
        this.submitting() || this.failure()?.conflict) return;
    const { interviewId } = view.data.schedule;
    this.save(interviewId, this.api.reschedule(interviewId, {
      ...fields, reason, rowVersion: hr.rowVersion, interviewers: hr.interviewers,
    }), 'Interview rescheduled.');
  }

  cancel(): void {
    const view = this.view();
    const hr = this.hr();
    if (!this.canCancel() || !hr || view.state !== 'ready' || this.action() !== 'cancel' ||
        this.submitting() || this.failure()?.conflict) return;
    const { reason, confirmed } = this.cancellation.getRawValue();
    if (!reason.trim() || reason.trim().length > 1000 || !confirmed) {
      this.validation.set('Enter a reason of up to 1000 characters and confirm the cancellation.');
      return;
    }
    this.validation.set('');
    const { interviewId } = view.data.schedule;
    this.save(interviewId, this.api.cancel(interviewId, {
      reason: reason.trim(), rowVersion: hr.rowVersion,
    }), 'Interview cancelled.');
  }

  saveFeedback(fields: Omit<SaveInterviewFeedbackRequest, 'rowVersion'>): void {
    const view = this.view();
    const hr = this.hr();
    if (!this.canAssess() || !hr || view.state !== 'ready' || this.action() !== 'feedback' ||
        this.submitting() || this.failure()?.conflict) return;

    const { interviewId } = view.data.schedule;
    this.save(interviewId, this.api.saveFeedback(interviewId, { ...fields, rowVersion: hr.rowVersion }),
      'Private feedback saved.');
  }

  complete(): void {
    const view = this.view();
    const hr = this.hr();
    if (!this.canComplete() || !hr || view.state !== 'ready' || this.action() !== 'complete' ||
        this.submitting() || this.failure()?.conflict) return;
    if (!this.completion.controls.confirmed.value) {
      this.validation.set('Confirm that the interview should be marked as completed.');
      return;
    }
    this.validation.set('');

    const { interviewId } = view.data.schedule;
    this.save(interviewId, this.api.complete(interviewId, {
      rowVersion: hr.rowVersion,
      feedbackVersion: hr.currentFeedbackVersion,
    }), 'Interview completed.');
  }

  private load(id: string) {
    return interviewView(this.api.getDetails(id)).pipe(
      switchMap((view) => {
        this.applicationStage.set(null);
        this.eligibilityUnavailable.set(false);
        if (view.state !== 'ready' || this.profile()?.role !== 'HRManager' ||
            !view.data.hrDetails?.rowVersion || view.data.schedule.status !== 'Scheduled') return of(view);
        const applicationId = view.data.schedule.applicationId;
        const eligibility = getInterviewApplication(this.http, applicationId).pipe(
          tap((application) => {
            if (application?.applicationId === applicationId) {
              this.applicationStage.set(application.stage);
            } else {
              this.eligibilityUnavailable.set(true);
            }
          }),
          catchError(() => {
            this.eligibilityUnavailable.set(true);
            return EMPTY;
          }),
          ignoreElements(),
        );
        return concat(of(view), eligibility);
      }),
    );
  }

  private save(
    id: string,
    request: Observable<InterviewOperationResult<InterviewDetailsResponse>>,
    notice: string,
  ): void {
    this.failure.set(null);
    this.success.set('');
    this.submitting.set(true);
    const isCurrent = () => id.toLowerCase() === this.route.snapshot.paramMap.get('interviewId')?.toLowerCase();
    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.submitting.set(false)),
    ).subscribe({
      next: (result) => {
        if (!isCurrent()) return;
        if (result?.success) {
          this.action.set(null);
          this.success.set(notice);
          this.refresh.next();
        } else {
          this.failure.set(interviewMutationError(result?.code));
        }
      },
      error: (error: unknown) => {
        if (isCurrent()) this.failure.set(interviewMutationError(error));
      },
    });
  }
}
