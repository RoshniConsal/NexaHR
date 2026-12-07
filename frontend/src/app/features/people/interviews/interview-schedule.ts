import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, distinctUntilChanged, expand, finalize, map, of, reduce, startWith, switchMap, tap } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { InterviewApiService } from './interview-api.service';
import { getInterviewApplication, InterviewApplication } from './interview-application';
import { InterviewScheduleForm, InterviewScheduleSubmission } from './interview-schedule-form';
import { guid, interviewMutationError } from './interview-view';

type ScheduleContext =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; application: InterviewApplication; usedRounds: readonly number[] };

const listPath = '/workspace/people/interviews';

function eligible(application: InterviewApplication): boolean {
  return !!application.rowVersion && (application.stage === 'Shortlisted' || application.stage === 'Interview');
}

function scheduleError(error: unknown): { message: string; conflict: boolean } {
  const code = error instanceof HttpErrorResponse && error.status === 409
    ? error.error?.code
    : error;

  if (code === 'InterviewScorecardUnavailable') {
    return {
      message: 'This application’s vacancy revision needs an interview scorecard with 1 to 100 criteria. Publishing a newer revision leaves this application linked to its original revision.',
      conflict: true,
    };
  }

  return interviewMutationError(error);
}

@Component({
  selector: 'app-interview-schedule',
  imports: [InterviewScheduleForm, RouterLink],
  templateUrl: './interview-schedule.html',
  styleUrl: './interview-screens.scss',
})
export class InterviewSchedule {
  private readonly http = inject(HttpClient);
  private readonly api = inject(InterviewApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refresh = new Subject<void>();

  readonly listPath = listPath;
  readonly submitting = signal(false);
  readonly saved = signal(false);
  readonly failure = signal<{ message: string; conflict: boolean } | null>(null);
  readonly eligible = eligible;
  readonly view = toSignal(this.route.paramMap.pipe(
    map((params) => guid(params.get('applicationId'))),
    distinctUntilChanged(),
    tap(() => {
      this.failure.set(null);
      this.saved.set(false);
    }),
    switchMap((id) => this.refresh.pipe(
      startWith(undefined),
      switchMap(() => this.load(id)),
    )),
  ), { initialValue: { state: 'loading' } });

  reload(): void {
    if (this.submitting()) return;
    this.failure.set(null);
    this.refresh.next();
  }

  schedule({ fields, roundNumber, interviewers }: InterviewScheduleSubmission): void {
    const view = this.view();
    if (this.submitting() || this.saved() || this.failure()?.conflict || this.auth.profile()?.role !== 'HRManager' ||
        view.state !== 'ready' || !eligible(view.application) || roundNumber === null ||
        view.usedRounds.includes(roundNumber)) return;

    const { applicationId, rowVersion } = view.application;
    if (!rowVersion) return;
    this.failure.set(null);
    this.submitting.set(true);
    this.api.schedule(applicationId, {
      ...fields, roundNumber, interviewers, applicationRowVersion: rowVersion,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.submitting.set(false)),
    ).subscribe({
      next: (result) => {
        if (applicationId.toLowerCase() !== this.route.snapshot.paramMap.get('applicationId')?.toLowerCase()) return;
        if (!result?.success) {
          this.failure.set(scheduleError(result?.code));
          return;
        }
        const interviewId = guid(result.data?.schedule?.interviewId ?? null);
        this.saved.set(true);
        void this.router.navigate(interviewId ? [listPath, interviewId] : [listPath], {
          queryParams: { applicationId },
          state: { interviewScheduled: true },
        });
      },
      error: (error: unknown) => {
        if (applicationId.toLowerCase() === this.route.snapshot.paramMap.get('applicationId')?.toLowerCase()) {
          this.failure.set(scheduleError(error));
        }
      },
    });
  }

  private load(id: string | undefined) {
    if (!id) return of<ScheduleContext>({ state: 'error', message: 'Application not found.' });
    return getInterviewApplication(this.http, id).pipe(
      switchMap((application) => {
        if (application?.applicationId?.toLowerCase() !== id.toLowerCase()) {
          return of<ScheduleContext>({ state: 'error', message: 'Application not found.' });
        }
        if (!eligible(application)) {
          return of<ScheduleContext>({ state: 'ready', application, usedRounds: [] });
        }

        const readPage = (page: number) => this.api.list({ applicationId: id, page, pageSize: 100 }).pipe(
          map((result) => {
            if (!result?.success || !result.data) throw result?.code;
            return result.data;
          }),
        );
        return readPage(1).pipe(
          expand((page) => page.page * page.pageSize < page.totalCount ? readPage(page.page + 1) : EMPTY),
          reduce((rounds, page) => rounds.concat(page.items.map((item) => item.roundNumber)), [] as number[]),
          map((rounds): ScheduleContext => ({
            state: 'ready', application, usedRounds: rounds.sort((a, b) => a - b),
          })),
        );
      }),
      catchError((error: unknown) => of<ScheduleContext>({
        state: 'error',
        message: error instanceof HttpErrorResponse && error.status === 404
          ? 'The application or its interview records could not be found.'
          : interviewMutationError(error).message,
      })),
      startWith<ScheduleContext>({ state: 'loading' }),
    );
  }
}
