import { Component, DestroyRef, HostListener, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, Observable, Subscription } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ApplicationService } from './application.service';
import {
  ApplicationDetails as ApplicationRecord,
  ApplicationTimelineResponse,
  ApplicationStageChangeResponse,
  ApplicationAiConsentUpdateResponse,
} from './application.models';
import { applicationStageLabel, applicationStageTone } from './application-stages';

@Component({
  selector: 'app-application-details',
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './application-details.html',
  styleUrl: './application-details.scss',
})
export class ApplicationDetails {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApplicationService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userId = this.auth.profile()?.userId;
  private request?: Subscription;
  private mutationRequest?: Subscription;

  readonly saving = signal(false);
  readonly mutationError = signal('');
  readonly mutationMessage = signal('');
  readonly withdrawalOpen = signal(false);
  readonly withdrawalReason = signal('');
  readonly withdrawalConfirmed = signal(false);
  readonly consentConfirmed = signal(false);
  readonly reloadRequired = signal(false);

  readonly applicationId = signal('');
  readonly record = signal<ApplicationRecord | null>(null);
  readonly timeline = signal<ApplicationTimelineResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  readonly stageLabel = applicationStageLabel;
  readonly stageTone = applicationStageTone;

  constructor() {
    effect(() => {
      if (!this.hasSession()) {
        this.request?.unsubscribe();
        this.mutationRequest?.unsubscribe();
        this.saving.set(false);
        this.mutationError.set('');
        this.mutationMessage.set('');
        this.reloadRequired.set(false);
        this.resetInputs();
        this.record.set(null);
        this.timeline.set(null);
        this.loading.set(false);
        this.error.set('');
      }
    });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.applicationId.set(params.get('applicationId') ?? '');
      this.load();
    });

    this.destroyRef.onDestroy(() => {
      this.request?.unsubscribe();
      this.mutationRequest?.unsubscribe();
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

  load(): void {
    if (this.saving()) return;

    this.resetInputs();
    this.request?.unsubscribe();
    this.record.set(null);
    this.timeline.set(null);
    this.error.set('');
    this.loading.set(false);

    if (!this.hasSession()) return;

    const id = this.applicationId();

    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
      this.error.set('Invalid application reference.');
      return;
    }

    this.loading.set(true);

    this.request = forkJoin({
      record: this.api.getDetails(id),
      timeline: this.api.getTimeline(id),
    }).subscribe({
      next: ({ record, timeline }) => {
        if (!this.hasSession() || this.applicationId() !== id) return;

        this.loading.set(false);

        if (
          record.applicationId !== id ||
          timeline.applicationId !== id ||
          record.stage !== timeline.currentStage
        ) {
          this.error.set('Application information has changed. Reload to continue.');
          return;
        }

        this.record.set(record);
        this.timeline.set(timeline);
        this.reloadRequired.set(false);
        this.mutationError.set('');
      },
      error: (err: HttpErrorResponse) => {
        if (!this.hasSession()) return;

        this.loading.set(false);
        this.error.set(
          err.status === 403 || err.status === 404
            ? 'This application is unavailable.'
            : 'Unable to load application details. Please try again.',
        );
      },
    });
  }

  private resetInputs(): void {
    this.withdrawalOpen.set(false);
    this.withdrawalReason.set('');
    this.withdrawalConfirmed.set(false);
    this.consentConfirmed.set(false);
  }

  private validRowVersion(value: string | null): value is string {
    if (!value || value.length !== 12) return false;

    try {
      const decoded = atob(value);
      return decoded.length === 8 && btoa(decoded) === value;
    } catch {
      return false;
    }
  }

  private ready(): boolean {
    const item = this.record();

    return !!(
      this.hasSession() &&
      !this.loading() &&
      !this.saving() &&
      !this.reloadRequired() &&
      item &&
      item.applicationId === this.applicationId() &&
      this.timeline()?.applicationId === item.applicationId &&
      this.timeline()?.currentStage === item.stage &&
      this.validRowVersion(item.rowVersion)
    );
  }

  canWithdraw(): boolean {
    const item = this.record();

    return (
      this.ready() &&
      !!item &&
      ['Applied', 'UnderReview', 'Shortlisted', 'Interview', 'OfferSent', 'OfferAccepted'].includes(
        item.stage,
      )
    );
  }

  validReason(): boolean {
    const reason = this.withdrawalReason();

    return (
      reason.trim().length > 0 &&
      reason.length <= 2000 &&
      !/[\u0000-\u001f\u007f-\u009f]/.test(reason)
    );
  }

  openWithdrawal(): void {
    if (!this.canWithdraw()) return;

    this.resetInputs();
    this.mutationError.set('');
    this.mutationMessage.set('');
    this.withdrawalOpen.set(true);
  }

  cancelWithdrawal(): void {
    if (!this.saving()) this.resetInputs();
  }

  withdraw(): void {
    const item = this.record();

    if (
      !item ||
      !this.canWithdraw() ||
      !this.withdrawalOpen() ||
      !this.validReason() ||
      !this.withdrawalConfirmed() ||
      !this.validRowVersion(item.rowVersion)
    )
      return;

    this.runMutation(
      this.api.withdraw(item.applicationId, {
        reason: this.withdrawalReason().trim(),
        rowVersion: item.rowVersion,
      }),
      'Withdrawal request completed. Review the refreshed application status.',
      (response: ApplicationStageChangeResponse) =>
        !!response &&
        response.applicationId === item.applicationId &&
        response.previousStage === item.stage &&
        response.currentStage === 'Withdrawn' &&
        !!response.eventId &&
        this.validRowVersion(response.rowVersion) &&
        response.rowVersion !== item.rowVersion,
    );
  }

  canChangeConsent(granted: boolean): boolean {
    const policy = this.record()?.aiConsentPolicy;

    return !!(
      this.ready() &&
      !this.withdrawalOpen() &&
      policy?.isConfigured &&
      policy.processingPolicyId &&
      policy.provider &&
      policy.textVersion &&
      (granted
        ? policy.canGrant && !policy.granted && policy.consentText
        : policy.canRevoke && policy.granted)
    );
  }

  changeConsent(granted: boolean): void {
    const item = this.record();
    const policy = item?.aiConsentPolicy;

    if (
      !item ||
      !policy ||
      !this.canChangeConsent(granted) ||
      !this.validRowVersion(item.rowVersion) ||
      !policy.provider ||
      !policy.processingPolicyId ||
      !policy.textVersion
    )
      return;

    if (granted && !this.consentConfirmed()) return;

    if (!granted && !window.confirm('Revoke permission for future AI processing?')) return;

    this.runMutation(
      this.api.updateAiConsent(item.applicationId, {
        provider: policy.provider,
        processingPolicyId: policy.processingPolicyId,
        textVersion: policy.textVersion,
        granted,
        rowVersion: item.rowVersion,
      }),
      'Consent update completed. Review the refreshed consent status.',
      (response: ApplicationAiConsentUpdateResponse) =>
        !!response &&
        response.applicationId === item.applicationId &&
        response.stage === item.stage &&
        this.validRowVersion(response.rowVersion) &&
        typeof response.changed === 'boolean' &&
        (!response.changed || response.rowVersion !== item.rowVersion) &&
        !!response.consent?.consentId &&
        response.consent.provider === policy.provider &&
        response.consent.processingPolicyId === policy.processingPolicyId &&
        response.consent.textVersion === policy.textVersion &&
        response.consent.granted === granted,
    );
  }

  private runMutation<T>(
    operation: Observable<T>,
    message: string,
    validate: (response: T) => boolean,
  ): void {
    if (!this.ready()) return;

    const id = this.applicationId();

    this.saving.set(true);
    this.mutationError.set('');
    this.mutationMessage.set('');

    this.mutationRequest = operation.subscribe({
      next: (response) => {
        if (!this.hasSession() || this.applicationId() !== id) return;

        this.saving.set(false);

        if (!validate(response)) {
          this.reloadRequired.set(true);
          this.resetInputs();
          this.mutationError.set(
            'The operation response could not be verified. Refresh and review the recorded status.',
          );
          return;
        }

        this.mutationMessage.set(message);
        this.reloadRequired.set(true);
        this.load();
      },
      error: (err: HttpErrorResponse) => {
        if (!this.hasSession() || this.applicationId() !== id) return;

        this.saving.set(false);
        this.reloadRequired.set(true);
        this.resetInputs();

        if (err.status === 409) {
          this.mutationError.set(
            'Application or consent policy changed. Refresh before taking another action.',
          );
        } else if (err.status === 0 || err.status >= 500) {
          this.mutationError.set(
            'The operation outcome could not be confirmed. Refresh and review the recorded status before trying again.',
          );
        } else {
          this.mutationError.set(
            'The requested action was not completed. Refresh the application and review its current status.',
          );
        }
      },
    });
  }

  canLeave(): boolean {
    if (!this.hasSession()) return true;
    if (this.saving()) return false;

    if (this.reloadRequired()) {
      return window.confirm('The latest operation status has not been verified. Leave this page?');
    }

    if (this.withdrawalReason().trim() || this.consentConfirmed()) {
      return window.confirm('Discard your unsubmitted changes?');
    }

    return true;
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent): void {
    if (
      this.hasSession() &&
      (this.saving() ||
        this.reloadRequired() ||
        this.withdrawalReason().trim() ||
        this.consentConfirmed())
    ) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
}
