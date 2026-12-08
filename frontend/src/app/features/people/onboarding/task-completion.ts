import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { UserProfile } from '../../../core/auth/auth.models';
import { AuthService } from '../../../core/auth/auth.service';
import { OnboardingApiService } from './onboarding-api.service';
import { CompleteOnboardingTaskRequest, OnboardingTask } from './onboarding.models';

export function canReviewCompletion(task: OnboardingTask, user: UserProfile | null): boolean {
  if (!user?.isActive || !user.emailConfirmed || !task.canComplete || task.status !== 'Pending' ||
      !Number.isInteger(task.taskVersion) || task.taskVersion < 1 || task.taskVersion > 2147483647 ||
      !/^[A-Za-z0-9+/]{10}[AEIMQUYcgkosw048]=$/.test(task.rowVersion) || task.rowVersion.length !== 12 ||
      task.ownerRole !== user.role) return false;

  switch (task.taskType) {
    case 'ProfileCompletion':
      return user.role === 'Employee' && task.assignedUserId === user.userId &&
        !!user.fullName.trim() && !!user.phoneNumber?.trim();
    case 'EquipmentProvision':
    case 'TeamInduction':
    case 'ExternalAccountConfirmation':
      return user.role === 'HRManager' && (task.assignedUserId === null || task.assignedUserId === user.userId);
    default:
      return false;
  }
}

interface Attempt {
  task: OnboardingTask;
  actorId: string;
  request: CompleteOnboardingTaskRequest;
}

@Component({
  selector: 'app-task-completion',
  imports: [ReactiveFormsModule],
  templateUrl: './task-completion.html',
  styleUrl: './onboarding.scss',
})
export class TaskCompletion {
  private readonly auth = inject(AuthService);
  private readonly api = inject(OnboardingApiService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reviewHeading = viewChild<ElementRef<HTMLElement>>('reviewHeading');
  private readonly feedback = viewChild<ElementRef<HTMLElement>>('feedback');
  private readonly formBuilder = inject(FormBuilder).nonNullable;

  readonly task = input.required<OnboardingTask>();
  readonly closed = output<void>();
  readonly reloadRequested = output<void>();
  readonly saved = output<boolean>();
  readonly form = this.formBuilder.group({
    note: ['', Validators.maxLength(2000)],
    confirmed: [false, Validators.requiredTrue],
  });
  readonly busy = signal(false);
  readonly error = signal('');
  readonly recovery = signal<'retry' | 'reload' | null>(null);
  private attempt: Attempt | null = null;

  constructor() {
    afterNextRender(() => this.reviewHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  submit(): void {
    if (this.busy() || this.recovery() || this.attempt) return;
    const task = this.task();
    const user = this.auth.profile();
    if (!user || !canReviewCompletion(task, user)) return;
    const fields = this.form.getRawValue();
    const note = fields.note.trim();
    if (fields.note.length > 2000 || /\p{Cc}/u.test(note) || (task.ownerRole === 'HRManager' && !note)) {
      this.report('Enter a completion note of up to 2,000 characters without line breaks or other control characters.');
      return;
    }
    if (!fields.confirmed) {
      this.report('Confirm that the task is complete before submitting.');
      return;
    }
    this.send({ task, actorId: user.userId, request: {
      taskVersion: task.taskVersion, rowVersion: task.rowVersion, completed: true,
      ...(note ? { completionNote: note } : {}),
    } });
  }

  retry(): void {
    if (!this.busy() && this.recovery() === 'retry' && this.attempt) this.send(this.attempt);
  }

  private matches(attempt: Attempt): boolean {
    return this.task() === attempt.task && this.auth.profile()?.userId === attempt.actorId &&
      canReviewCompletion(attempt.task, this.auth.profile());
  }

  private send(attempt: Attempt): void {
    if (!this.matches(attempt)) return;
    this.attempt = attempt;
    this.error.set('');
    this.recovery.set(null);
    this.busy.set(true);
    this.api.complete(attempt.task.taskId, attempt.request).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: (response) => {
        if (!this.matches(attempt)) return;
        const task = response?.task;
        if (task?.taskId === attempt.task.taskId && task.employeeId === attempt.task.employeeId &&
            task.taskVersion === attempt.request.taskVersion && task.status === 'Completed') {
          this.saved.emit(response.isReplay);
        } else {
          this.report('The server did not confirm the result. Check the original submission before sending any changes.', 'retry');
        }
      },
      error: (error: unknown) => {
        if (this.matches(attempt)) this.handleFailure(error);
      },
    });
  }

  private handleFailure(error: unknown): void {
    const status = error instanceof HttpErrorResponse ? error.status : undefined;
    // HttpClient can report a parsing error after the server has returned success.
    if (status === undefined || status === 0 || status === 408 || status >= 500 ||
        (status >= 200 && status < 300)) {
      this.report('The completion result is unknown. Check the original submission to safely retry the same details.', 'retry');
      return;
    }

    this.attempt = null;
    switch (status) {
      case 409:
        this.report('The task changed or a prerequisite is no longer met. Reload the checklist before reviewing it again.', 'reload');
        break;
      case 403:
      case 404:
        this.report('This task is no longer available for you to complete. Reload the checklist.', 'reload');
        break;
      case 401:
        this.report('Sign in again to continue.', 'reload');
        break;
      case 400:
        this.report('The server rejected the completion details. Review the note and task prerequisites before trying again.');
        break;
      default:
        this.report('Completion could not be submitted. Review the task and try again.');
    }
  }

  private report(message: string, recovery: 'retry' | 'reload' | null = null): void {
    this.error.set(message);
    this.recovery.set(recovery);
    afterNextRender(() => this.feedback()?.nativeElement.focus(), { injector: this.injector });
  }
}
