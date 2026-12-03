import { RouterLink } from '@angular/router';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AuthService } from '../../../../core/auth/auth.service';

import type {
  UserProfile,
} from '../../../../core/auth/auth.models';

import type {
  ProcessingPolicyResponse,
} from '../../models/privacy.models';

import { PrivacyApiService } from '../../services/privacy-api.service';

import {
  emptyPolicyDraft,
  policyToDraft,
  validatePolicyDraft,
  POLICY_TEXT_LIMITS,
  type PolicyTextField,
} from './policy-validation';

@Component({
  selector: 'app-processing-policy',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './processing-policy.html',
  styleUrl: './processing-policy.scss',
})
export class ProcessingPolicy {
  private readonly auth = inject(AuthService);
  private readonly api = inject(PrivacyApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly owner = signal<UserProfile | null>(null);
  private generation = 0;

  readonly policy = signal<ProcessingPolicyResponse | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly editing = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  readonly refreshRequired = signal(false);

  draft = emptyPolicyDraft();
  confirmed = false;

  readonly visiblePolicy = computed(() => {
    const actor = this.auth.profile();

    return actor &&
      actor === this.owner() &&
      actor.isActive &&
      actor.emailConfirmed
      ? this.policy()
      : null;
  });

  readonly canEdit = computed(() => {
    const actor = this.auth.profile();
    const policy = this.visiblePolicy();

    return actor?.role === 'HRManager' &&
      policy !== null &&
      policy.isRestricted === false &&
      policy.realDataProcessingEnabled === false &&
      !this.refreshRequired();
  });

  readonly textFields: ReadonlyArray<{
    key: PolicyTextField;
    label: string;
    max: number;
  }> = [
    { key: 'processingPurpose', label: 'Processing purpose', max: POLICY_TEXT_LIMITS.processingPurpose },
    { key: 'dataCategories', label: 'Data categories', max: POLICY_TEXT_LIMITS.dataCategories },
    { key: 'providerName', label: 'Provider name', max: POLICY_TEXT_LIMITS.providerName },
    { key: 'providerRetention', label: 'Provider retention', max: POLICY_TEXT_LIMITS.providerRetention },
    { key: 'providerAccessPolicy', label: 'Provider access policy', max: POLICY_TEXT_LIMITS.providerAccessPolicy },
    { key: 'processingLocation', label: 'Processing location', max: POLICY_TEXT_LIMITS.processingLocation },
    { key: 'legalHoldPolicy', label: 'Legal hold policy', max: POLICY_TEXT_LIMITS.legalHoldPolicy },
    { key: 'approvalReference', label: 'Approval reference', max: POLICY_TEXT_LIMITS.approvalReference },
  ];

  constructor() {
    effect(() => {
      const actor = this.auth.profile();

      untracked(() => {
        this.clear();

        if (actor?.isActive && actor.emailConfirmed) {
          this.load();
        }
      });
    });

    this.destroyRef.onDestroy(() => {
      this.generation++;
    });
  }

  private clear(): void {
    this.generation++;
    this.owner.set(null);
    this.policy.set(null);
    this.loading.set(false);
    this.saving.set(false);
    this.editing.set(false);
    this.error.set('');
    this.success.set('');
    this.refreshRequired.set(false);
    this.draft = emptyPolicyDraft();
    this.confirmed = false;
  }

  private current(
    actor: UserProfile,
    generation: number,
  ): boolean {
    return this.auth.profile() === actor &&
      this.generation === generation &&
      actor.isActive &&
      actor.emailConfirmed;
  }

  private safePolicy(
    value: ProcessingPolicyResponse,
    actor: UserProfile,
  ): ProcessingPolicyResponse | null {
    if (
      !value ||
      typeof value.isConfigured !== 'boolean' ||
      typeof value.isRestricted !== 'boolean' ||
      value.realDataProcessingEnabled !== false
    ) {
      return null;
    }

    if (
      value.isConfigured &&
      (!Number.isInteger(value.version) ||
        (value.version ?? 0) < 1)
    ) {
      return null;
    }

    if (!value.isConfigured && value.version !== null) {
      return null;
    }

    if (value.isRestricted || actor.role !== 'HRManager') {
      if (!value.isRestricted) {
        return null;
      }

      // Retain only the permitted policy status metadata.
      return {
        isConfigured: value.isConfigured,
        isRestricted: true,
        realDataProcessingEnabled: false,
        version: value.version,
        policyId: null,
        candidateRetentionDays: null,
        employmentRetentionDays: null,
        auditRetentionDays: null,
        candidateRetentionAction: null,
        employmentRetentionAction: null,
        auditRetentionAction: null,
        processingPurpose: null,
        dataCategories: null,
        providerName: null,
        providerRetention: null,
        providerTrainingAllowed: null,
        providerAccessPolicy: null,
        processingLocation: null,
        legalHoldPolicy: null,
        approvalReference: null,
        approvedByUserId: null,
        approvedAtUtc: null,
        recordedByUserId: null,
        createdAtUtc: null,
      };
    }

    return { ...value };
  }

  load(): void {
    if (this.saving()) return;

    const actor = this.auth.profile();
    this.clear();

    if (!actor?.isActive || !actor.emailConfirmed) {
      this.error.set('An active verified session is required.');
      return;
    }

    const generation = this.generation;
    this.owner.set(actor);
    this.loading.set(true);

    this.api.getProcessingPolicy()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          if (!this.current(actor, generation)) return;

          this.loading.set(false);

          const safe = this.safePolicy(response, actor);

          if (!safe) {
            this.error.set('The policy response could not be verified.');
            return;
          }

          this.policy.set(safe);
        },
        error: error => {
          if (!this.current(actor, generation)) return;

          this.loading.set(false);
          this.error.set(this.errorMessage(error));
        },
      });
  }

  beginEdit(): void {
    const policy = this.visiblePolicy();

    if (!policy || !this.canEdit() || this.saving()) return;

    this.draft = policyToDraft(policy);
    this.confirmed = false;
    this.error.set('');
    this.success.set('');
    this.editing.set(true);
  }

  cancel(): void {
    if (this.saving()) return;

    this.editing.set(false);
    this.draft = emptyPolicyDraft();
    this.confirmed = false;
    this.error.set('');
  }

  submit(): void {
    const actor = this.auth.profile();
    const policy = this.visiblePolicy();

    if (
      !actor ||
      !policy ||
      !this.canEdit() ||
      !this.editing() ||
      this.saving()
    ) return;

    this.error.set('');
    this.success.set('');

    if (!this.confirmed) {
      this.error.set('Confirm the approval evidence before saving.');
      return;
    }

    const version = policy.isConfigured
      ? policy.version
      : 0;

    if (version === null) {
      this.invalidate('Reload the latest policy.');
      return;
    }

    const result = validatePolicyDraft(this.draft, version);

    if (!result.valid) {
      this.error.set(result.message);
      return;
    }

    const request = { ...result.request };
    const generation = this.generation;

    this.saving.set(true);

    this.api.updateProcessingPolicy(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          if (!this.current(actor, generation)) return;

          this.saving.set(false);

          const updated = this.safePolicy(response, actor);

          if (
            !updated ||
            updated.isRestricted ||
            !updated.isConfigured ||
            updated.version !== version + 1
          ) {
            this.invalidate('The update could not be confirmed. Reload the policy.');
            return;
          }

          this.policy.set(updated);
          this.editing.set(false);
          this.draft = emptyPolicyDraft();
          this.confirmed = false;
          this.success.set('Processing policy version saved.');
        },
        error: error => {
          if (!this.current(actor, generation)) return;

          this.saving.set(false);

          const status = error instanceof HttpErrorResponse
            ? error.status
            : 0;

          if (
            status === 0 ||
            status === 401 ||
            status === 403 ||
            status === 409 ||
            status >= 500
          ) {
            this.invalidate(this.errorMessage(error));
            return;
          }

          this.error.set(this.errorMessage(error));
        },
      });
  }

  private invalidate(message: string): void {
    this.policy.set(null);
    this.refreshRequired.set(true);
    this.editing.set(false);
    this.draft = emptyPolicyDraft();
    this.confirmed = false;
    this.error.set(message);
  }

  private errorMessage(error: unknown): string {
    const status = error instanceof HttpErrorResponse
      ? error.status
      : 0;

    switch (status) {
      case 400:
        return 'The supplied policy or approval evidence is invalid.';
      case 401:
        return 'Your session has expired. Sign in again.';
      case 403:
        return 'You do not have the required governance permission.';
      case 409:
        return 'The policy version has changed. Reload before retrying.';
      case 429:
        return 'Too many requests. Try again shortly.';
      default:
        return 'Unable to confirm the operation. Reload before retrying.';
    }
  }
}
