import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { distinctUntilChanged, finalize, map } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { OfferApiService } from '../offers/offer-api.service';
import { ActivationApiService } from './activation-api.service';
import { ActivationRead, readActivationEmployment } from './activation-employment';
import { ActivateEmployeeRequest, ApplicationWorkEmailVerificationResponse, EmployeeActivationResponse } from './activation.models';
import { verificationError, verificationGuid } from './verification-context';

export interface ConfirmedActivationEmail {
  normalizedWorkEmail: string;
  record: ApplicationWorkEmailVerificationResponse;
}

interface ActivationMaterial {
  applicationId: string;
  offerVersionId: string;
  version: number;
  verificationId: string;
  email: string;
  terms: string;
  departmentId: string;
  departmentName: string;
  designation: string;
  joiningDate: string;
  vacancyRevisionId: string;
}

interface ActivationAttempt {
  applicationId: string;
  actorId: string;
  key: string;
  request: ActivateEmployeeRequest;
}

const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'medium' });
const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });

function sameMaterial(left: ActivationMaterial | null, right: ActivationMaterial | null): boolean {
  return left !== null && right !== null && JSON.stringify(left) === JSON.stringify(right);
}

function activationMaterial(read: ActivationRead, verified: ConfirmedActivationEmail): ActivationMaterial | null {
  const { context, employment } = read;
  const { application, offer } = context;
  const { record } = verified;
  const confirmedAt = record.confirmedAtUtc ? Date.parse(record.confirmedAtUtc) : NaN;
  if (read.blocker || !employment || !offer?.response || !application.rowVersion || !offer.rowVersion ||
    record.status !== 'Confirmed' || record.applicationId !== application.applicationId ||
    record.offerVersionId !== offer.offerVersionId || !verificationGuid(record.verificationId) ||
    !(confirmedAt >= Date.parse(offer.response.respondedAtUtc) &&
      confirmedAt < Date.parse(record.expiresAtUtc) && confirmedAt <= Date.now())) return null;
  return {
    applicationId: application.applicationId, offerVersionId: offer.offerVersionId, version: offer.version,
    verificationId: record.verificationId, email: verified.normalizedWorkEmail, terms: offer.terms, ...employment,
  };
}

@Component({
  selector: 'app-employee-activation-form',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './employee-activation-form.html',
  styleUrl: './verification.scss',
})
export class EmployeeActivationForm {
  private readonly api = inject(ActivationApiService);
  private readonly http = inject(HttpClient);
  private readonly offers = inject(OfferApiService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly confirmationInput = viewChild<ElementRef<HTMLInputElement>>('confirmationInput');
  private readonly employeeNumberInput = viewChild<ElementRef<HTMLInputElement>>('employeeNumberInput');
  private generation = 0;
  private readonly prepared = signal<ActivationMaterial | null>(null);
  private readonly attempt = signal<ActivationAttempt | null>(null);
  private applicationId: string | undefined;

  readonly canViewOnboarding = computed(() => this.auth.profile()?.role === 'HRManager');
  readonly verified = input<ConfirmedActivationEmail | null>(null);
  readonly verificationLocked = output<boolean>();
  readonly refreshRequested = output<void>();
  readonly activated = output<void>();
  readonly busy = signal(false);
  readonly result = signal<EmployeeActivationResponse | null>(null);
  readonly error = signal('');
  readonly reloadRequired = signal(false);
  readonly review = signal<{ material: ActivationMaterial; employeeNumber: string } | null>(null);
  readonly hasAttempt = computed(() => !!this.attempt());
  readonly material = computed(() => {
    const prepared = this.prepared();
    const verified = this.verified();
    return prepared && verified && verified.record.applicationId === prepared.applicationId &&
      verified.record.offerVersionId === prepared.offerVersionId && verified.record.verificationId === prepared.verificationId &&
      verified.normalizedWorkEmail === prepared.email ? prepared : null;
  });
  readonly form = inject(FormBuilder).nonNullable.group({ employeeNumber: '', confirmed: false });
  readonly joiningDate = (value: string) => date.format(new Date(value + 'T00:00:00Z'));
  readonly timestamp = (value: string) => time.format(new Date(value));

  ngOnChanges(): void {
    this.prepared.set(null);
    this.resetReview();
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(
      map((params) => verificationGuid(params.get('applicationId'))),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((id) => {
      this.applicationId = id;
      this.generation++;
      this.prepared.set(null);
      this.attempt.set(null);
      this.result.set(null);
      this.review.set(null);
      this.error.set('');
      this.reloadRequired.set(false);
      this.busy.set(false);
      this.form.reset();
    });
  }

  prepare(): void {
    const verified = this.verified();
    if (!verified || !this.applicationId || this.auth.profile()?.role !== 'HRManager' ||
      this.busy() || this.attempt() || this.result() || this.reloadRequired()) return;
    this.error.set('');
    this.prepared.set(null);
    this.resetReview();
    this.read(verified, (read, material) => {
      this.prepared.set(material);
      if (!material) {
        this.reloadRequired.set(true);
        this.error.set(read.blocker || 'The confirmed email no longer matches the accepted offer.');
      }
    });
  }

  reviewActivation(): void {
    const material = this.material();
    if (!material || this.busy() || this.attempt() || this.result() || this.reloadRequired()) return;
    const value = this.form.controls.employeeNumber.value;
    const employeeNumber = value.trim();
    if (!employeeNumber || value.length > 50 || /[\p{Cc}]/u.test(value)) {
      this.error.set('Enter an employee number of up to 50 characters without control characters.');
      return;
    }
    this.error.set('');
    this.form.controls.confirmed.reset();
    this.review.set({ material, employeeNumber });
    afterNextRender(() => this.confirmationInput()?.nativeElement.focus(), { injector: this.injector });
  }

  edit(): void {
    if (!this.busy() && !this.attempt()) {
      this.error.set('');
      this.resetReview();
      afterNextRender(() => this.employeeNumberInput()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  confirm(): void {
    const verified = this.verified();
    const review = this.review();
    const actor = this.auth.profile();
    if (!verified || !review || !sameMaterial(review.material, this.material()) || this.busy() ||
      this.attempt() || this.result() || this.reloadRequired() || actor?.role !== 'HRManager') return;
    if (!this.form.controls.confirmed.value) {
      this.error.set('Confirm that the reviewed employment details should be activated.');
      return;
    }
    this.error.set('');
    this.read(verified, (read, material) => {
      const currentActor = this.auth.profile();
      const { application, offer } = read.context;
      if (!material || !sameMaterial(review.material, material) ||
        !sameMaterial(review.material, this.material()) || !application.rowVersion || !offer?.rowVersion ||
        currentActor?.userId !== actor.userId || currentActor.role !== 'HRManager') {
        this.resetReview();
        this.prepared.set(material);
        this.reloadRequired.set(!material);
        this.error.set(read.blocker || 'Activation context changed. Review the current employment details before confirming again.');
        return;
      }

      let key: string;
      try {
        key = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),
          (byte) => byte.toString(16).padStart(2, '0')).join('');
      } catch {
        this.error.set('A secure activation key could not be generated. Try again in a supported browser.');
        return;
      }
      const attempt: ActivationAttempt = {
        applicationId: application.applicationId, actorId: actor.userId, key,
        request: {
          offerVersionId: offer.offerVersionId, workEmailVerificationId: material.verificationId,
          employeeNumber: review.employeeNumber, departmentId: material.departmentId,
          designation: material.designation, joiningDate: material.joiningDate,
          applicationRowVersion: application.rowVersion, offerVersionRowVersion: offer.rowVersion,
        },
      };
      this.attempt.set(attempt);
      this.verificationLocked.emit(true);
      this.send(attempt);
    }, true);
  }

  retry(): void {
    const attempt = this.attempt();
    if (!attempt || this.busy() || this.result()) return;
    const actor = this.auth.profile();
    if (actor?.role !== 'HRManager' || actor.userId !== attempt.actorId ||
      this.applicationId !== attempt.applicationId.toLowerCase()) return;
    this.error.set('');
    this.send(attempt, true);
  }

  reload(): void {
    if (this.busy()) return;
    if (!this.attempt()) {
      this.error.set('');
      this.prepared.set(null);
      this.resetReview();
      this.reloadRequired.set(false);
    }
    this.refreshRequested.emit();
  }

  private resetReview(): void {
    this.review.set(null);
    this.form.controls.confirmed.reset();
  }

  private read(
    verified: ConfirmedActivationEmail,
    next: (read: ActivationRead, material: ActivationMaterial | null) => void,
    submitting = false,
  ): void {
    const id = this.applicationId;
    const generation = this.generation;
    if (!id || verified.record.applicationId.toLowerCase() !== id) return;
    this.busy.set(true);
    if (submitting) this.verificationLocked.emit(true);
    readActivationEmployment(this.http, this.offers, id).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        if (generation === this.generation && !this.attempt()) {
          this.busy.set(false);
          if (submitting) this.verificationLocked.emit(false);
        }
      }),
    ).subscribe({
      next: (read) => {
        if (generation === this.generation) next(read, activationMaterial(read, verified));
      },
      error: (error: unknown) => {
        if (generation !== this.generation) return;
        const failure = verificationError(error);
        if (failure.conflict || (error instanceof HttpErrorResponse && error.status === 404)) {
          this.prepared.set(null);
          this.resetReview();
          this.reloadRequired.set(true);
        }
        this.error.set(failure.message);
      },
    });
  }

  private send(attempt: ActivationAttempt, retrying = false): void {
    const generation = this.generation;
    this.busy.set(true);
    this.api.activate(attempt.applicationId, attempt.request, attempt.key).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { if (generation === this.generation) this.busy.set(false); }),
    ).subscribe({
      next: (result) => {
        if (generation !== this.generation) return;
        if (result?.applicationId !== attempt.applicationId || result.offerVersionId !== attempt.request.offerVersionId ||
          result.applicationStage !== 'Hired' || result.role !== 'Employee' || !verificationGuid(result.employeeId)) {
          this.error.set('The activation outcome could not be verified. Retry the same submitted request to recover it.');
          return;
        }
        this.result.set(result);
        this.attempt.set(null);
        this.resetReview();
        this.activated.emit();
      },
      error: (error: unknown) => {
        if (generation !== this.generation) return;
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        const code: unknown = error instanceof HttpErrorResponse ? error.error?.errorCode : undefined;
        if (status === 0 || status >= 500 || status === 429 || (retrying && (status === 401 || status === 403)) ||
          code === 'ActivationConcurrencyConflict') {
          this.error.set(status === 429
            ? 'Too many requests. Wait before retrying the same activation.'
            : status === 401 || status === 403
              ? 'Activation requires the original authorized HR session. The submitted request is retained in this workflow.'
              : 'The outcome may be unknown or the request may have conflicted. Retry the same submitted activation to recover its result.');
          return;
        }

        this.attempt.set(null);
        this.verificationLocked.emit(false);
        this.resetReview();
        this.reloadRequired.set(status === 409 || status === 404);
        this.error.set(code === 'IdempotencyKeyConflict'
          ? 'This activation key belongs to a different request. Reload current data before starting another attempt.'
          : status === 409 || status === 404
            ? 'The application or activation context is no longer current. Reload before preparing another attempt.'
            : status === 401 || status === 403
              ? 'You do not have access to activate this application.'
              : 'The activation request was rejected. Check the employee number and review the details again.');
      },
    });
  }
}
