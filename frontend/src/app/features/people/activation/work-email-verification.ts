import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, distinctUntilChanged, finalize, map, of, startWith, switchMap, tap } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { OfferApiService } from '../offers/offer-api.service';
import { ActivationApiService } from './activation-api.service';
import { ApplicationWorkEmailVerificationResponse } from './activation.models';
import { EmployeeActivationForm } from './employee-activation-form';
import { readVerificationContext, verificationError, verificationGuid, VerificationContext } from './verification-context';

const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });
const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'medium' });

function emailValue(control: AbstractControl<string>): string {
  return control.value.trim();
}

function workEmailValidator(control: AbstractControl<string>) {
  const email = emailValue(control);
  // The server validates mailbox syntax and uniqueness. This rejects blank and non-mailbox input without a domain allow-list.
  return email.length > 0 && email.length <= 256 && !/[\p{Cc}<>]/u.test(email) &&
    /^[^\s@]+@[^\s@]+$/.test(email) ? null : { workEmail: true };
}

interface VerificationState {
  normalizedWorkEmail: string;
  record: ApplicationWorkEmailVerificationResponse;
}

@Component({
  selector: 'app-work-email-verification',
  imports: [ReactiveFormsModule, RouterLink, EmployeeActivationForm],
  templateUrl: './work-email-verification.html',
  styleUrl: './verification.scss',
})
export class WorkEmailVerification {
  private readonly api = inject(ActivationApiService);
  private readonly offers = inject(OfferApiService);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refresh = new Subject<void>();
  private requestContext = 0;

  readonly context = signal<VerificationContext | null>(null);
  readonly loading = signal(true);
  readonly activationLocked = signal(false);
  readonly activationSucceeded = signal(false);
  readonly submitting = signal(false);
  readonly failure = signal<ReturnType<typeof verificationError> | null>(null);
  readonly notice = signal('');
  readonly verification = signal<VerificationState | null>(null);
  readonly confirmedVerification = computed(() => {
    const value = this.verification();
    const context = this.context();
    return !this.loading() && !this.submitting() && !!context && !context.blocker &&
      value?.record.status === 'Confirmed' && value.record.confirmedAtUtc &&
      value.record.applicationId === context.application.applicationId &&
      value.record.offerVersionId === context.offer?.offerVersionId ? value : null;
  });
  readonly action = signal<'request' | 'check' | null>(null);
  readonly validation = signal('');
  readonly form = inject(FormBuilder).nonNullable.group({
    workEmail: ['', workEmailValidator],
    confirmed: [false, Validators.requiredTrue],
  });

  readonly timestamp = (value: string) => time.format(new Date(value));
  readonly joiningDate = (value: string) => date.format(new Date(value + 'T00:00:00Z'));

  ngOnInit(): void {
    this.route.paramMap.pipe(
      map((params) => verificationGuid(params.get('applicationId'))), distinctUntilChanged(),
      tap(() => {
        this.requestContext++;
        this.activationLocked.set(false);
        this.activationSucceeded.set(false);
        this.form.reset();
        this.action.set(null);
        this.verification.set(null);
        this.notice.set('');
        this.validation.set('');
      }),
      switchMap((id) => id ? this.refresh.pipe(
        startWith(undefined),
        switchMap(() => {
          this.loading.set(true);
          this.context.set(null);
          this.failure.set(null);
          return readVerificationContext(this.http, this.offers, id).pipe(
            catchError((error: unknown) => {
              this.failure.set(verificationError(error));
              this.loading.set(false);
              return EMPTY;
            }),
          );
        }),
      ) : this.missingApplication()),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((context) => {
      this.applyContext(context);
      this.loading.set(false);
    });

    this.form.controls.workEmail.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      this.requestContext++;
      const current = this.verification();
      if (current && current.normalizedWorkEmail !== value.trim().toUpperCase()) {
        this.verification.set(null);
        this.notice.set('');
      }
      this.action.set(null);
      this.form.controls.confirmed.reset();
      this.validation.set('');
      if (!this.failure()?.conflict) this.failure.set(null);
    });
  }

  choose(action: 'request' | 'check'): void {
    if (this.activationLocked() || this.submitting() || this.loading() || this.failure()?.conflict ||
      this.context()?.blocker || !this.context()?.offer) return;
    if (this.form.controls.workEmail.invalid) {
      this.validation.set('Enter a valid work email of up to 256 characters.');
      return;
    }
    this.validation.set('');
    this.action.set(action);
    this.form.controls.confirmed.reset();
  }

  reload(): void {
    if (this.submitting()) return;
    this.action.set(null);
    this.form.controls.confirmed.reset();
    this.refresh.next();
  }

  submit(): void {
    const context = this.context();
    const action = this.action();
    const actor = this.auth.profile();
    if (this.activationLocked() || !context?.offer || !context.application.rowVersion || context.blocker || !action ||
      actor?.role !== 'HRManager' || this.submitting() || this.loading() || this.failure()?.conflict) return;
    if (this.form.invalid) {
      this.validation.set('Enter a valid work email and confirm this verification action.');
      return;
    }

    const workEmail = emailValue(this.form.controls.workEmail);
    const normalizedWorkEmail = workEmail.toUpperCase();
    const { applicationId } = context.application;
    const offerVersionId = context.offer.offerVersionId;
    const requestContext = this.requestContext;
    this.failure.set(null);
    this.validation.set('');
    this.submitting.set(true);
    const selected = action === 'check'
      ? readVerificationContext(this.http, this.offers, applicationId.toLowerCase()).pipe(
        catchError((error: unknown) => {
          if (requestContext === this.requestContext) {
            this.context.set(null);
            this.verification.set(null);
            this.notice.set('');
            this.failure.set(verificationError(error));
          }
          return EMPTY;
        }),
      )
      : of(context);
    selected.pipe(
      switchMap((current) => {
        if (requestContext !== this.requestContext) return EMPTY;
        const currentActor = this.auth.profile();
        if (currentActor?.userId !== actor.userId || currentActor.role !== 'HRManager') {
          this.action.set(null);
          this.form.controls.confirmed.reset();
          this.failure.set({ message: 'Verification requires the original authorized HR session.', conflict: false, terminal: false });
          return EMPTY;
        }
        this.applyContext(current);
        if (current.blocker || current.offer?.offerVersionId !== offerVersionId || !current.application.rowVersion) {
          this.action.set(null);
          this.form.controls.confirmed.reset();
          this.failure.set({
            message: 'The accepted offer context changed. Review the current application and reload before continuing.',
            conflict: true, terminal: false,
          });
          return EMPTY;
        }
        return this.api.requestWorkEmailVerification(applicationId, {
          workEmail, offerVersionId, applicationRowVersion: current.application.rowVersion,
        });
      }),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.submitting.set(false)),
    ).subscribe({
      next: (record) => {
        if (requestContext !== this.requestContext) return;
        if (record?.applicationId !== applicationId || record.offerVersionId !== offerVersionId ||
          !verificationGuid(record.verificationId) || (record.status !== 'Pending' && record.status !== 'Confirmed') ||
          (record.status === 'Confirmed' && !record.confirmedAtUtc)) {
          this.verification.set(null);
          this.failure.set({ message: 'The verification response could not be matched to this application and offer.',
            conflict: true, terminal: false });
          return;
        }
        this.verification.set({ normalizedWorkEmail, record });
        this.action.set(null);
        this.form.controls.confirmed.reset();
        this.notice.set(record.status === 'Confirmed' ? 'Work email confirmed. HR can continue when activation is available.'
          : action === 'request' ? 'Verification requested. The backend handles email delivery.'
          : 'Verification is pending. The backend handles email delivery if a new request was needed.');
      },
      error: (error: unknown) => {
        if (requestContext !== this.requestContext) return;
        const failure = verificationError(error);
        if (failure.conflict) {
          this.verification.set(null);
          this.notice.set('');
        }
        this.failure.set(failure);
      },
    });
  }

  private applyContext(context: VerificationContext): void {
    const record = this.verification()?.record;
    if (context.blocker || (record && (record.applicationId !== context.application.applicationId ||
      record.offerVersionId !== context.offer?.offerVersionId))) {
      this.verification.set(null);
      this.notice.set('');
    }
    this.context.set(context);
  }

  private missingApplication() {
    this.loading.set(false);
    this.context.set(null);
    this.failure.set({ message: 'The application or offer could not be found.', conflict: false, terminal: false });
    return EMPTY;
  }
}
