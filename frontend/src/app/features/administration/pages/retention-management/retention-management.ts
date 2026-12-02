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
import type { Observable } from 'rxjs';

import { AuthService } from '../../../../core/auth/auth.service';

import type {
  UserProfile,
} from '../../../../core/auth/auth.models';

import type {
  ProcessingPolicyResponse,
  RetentionPreviewRequest,
  RetentionPreviewResponse,
  RetentionRunResponse,
} from '../../models/privacy.models';

import { PrivacyApiService } from '../../services/privacy-api.service';

import { isPrivacyGuid } from '../processing-policy/policy-validation';

import {
  RETENTION_CATEGORIES,
  canManageRetention,
  createPreviewRequest,
  createAuthorizationRequest,
  isBlockedPreview,
  isBlockedRun,
  matchesBlockedAuthorization,
  retentionBlockMessage,
} from './retention-validation';

@Component({
  selector: 'app-retention-management',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './retention-management.html',
  styleUrl: './retention-management.scss',
})
export class RetentionManagement {
  private readonly auth = inject(AuthService);
  private readonly api = inject(PrivacyApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly owner = signal<UserProfile | null>(null);
  private generation = 0;

  readonly policy = signal<ProcessingPolicyResponse | null>(null);
  readonly preview = signal<RetentionPreviewResponse | null>(null);
  readonly run = signal<RetentionRunResponse | null>(null);

  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');

  readonly categories = RETENTION_CATEGORIES;
  readonly blockMessage = retentionBlockMessage;

  category = '';
  maxRecords: number | null = null;
  reason = '';
  confirmed = false;
  lookupId = '';

  private previewRequest: RetentionPreviewRequest | null = null;

  readonly authorized = computed(() => {
    const actor = this.auth.profile();

    return actor !== null &&
      actor === this.owner() &&
      actor.role === 'HRManager' &&
      actor.isActive &&
      actor.emailConfirmed &&
      this.policy()?.isRestricted === false &&
      this.policy()?.realDataProcessingEnabled === false;
  });

  readonly canPreview = computed(() =>
    this.authorized() &&
    canManageRetention(this.policy())
  );

  constructor() {
    effect(() => {
      const actor = this.auth.profile();

      untracked(() => {
        this.clear();

        if (
          actor?.role === 'HRManager' &&
          actor.isActive &&
          actor.emailConfirmed
        ) {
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
    this.preview.set(null);
    this.run.set(null);
    this.busy.set(false);
    this.error.set('');
    this.message.set('');
    this.previewRequest = null;
    this.category = '';
    this.maxRecords = null;
    this.reason = '';
    this.confirmed = false;
    this.lookupId = '';
  }

  private current(
    actor: UserProfile,
    generation: number,
  ): boolean {
    return this.auth.profile() === actor &&
      this.owner() === actor &&
      this.generation === generation &&
      actor.role === 'HRManager' &&
      actor.isActive &&
      actor.emailConfirmed;
  }

  private perform<T>(
    operation: () => Observable<T>,
    receive: (value: T) => void,
  ): void {
    const actor = this.auth.profile();

    if (
      !actor ||
      !this.current(actor, this.generation) ||
      this.busy()
    ) return;

    const generation = ++this.generation;

    this.busy.set(true);
    this.error.set('');
    this.message.set('');

    operation()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: value => {
          if (!this.current(actor, generation)) return;

          this.busy.set(false);
          receive(value);
        },
        error: error => {
          if (!this.current(actor, generation)) return;

          this.clear();
          this.error.set(this.errorMessage(error));
        },
      });
  }

  load(): void {
    if (this.busy()) return;

    const actor = this.auth.profile();

    this.clear();

    if (
      actor?.role !== 'HRManager' ||
      !actor.isActive ||
      !actor.emailConfirmed
    ) {
      this.error.set('Privacy governance permission is required.');
      return;
    }

    this.owner.set(actor);

    this.perform(
      () => this.api.getProcessingPolicy(),
      policy => {
        if (
          !policy ||
          policy.isRestricted !== false ||
          policy.realDataProcessingEnabled !== false
        ) {
          this.error.set('Privacy governance access is unavailable.');
          return;
        }

        this.policy.set({ ...policy });
      },
    );
  }

  changePreviewInputs(): void {
    this.preview.set(null);
    this.previewRequest = null;
    this.reason = '';
    this.confirmed = false;
    this.error.set('');
    this.message.set('');
  }

  requestPreview(): void {
    if (!this.canPreview() || this.busy()) return;

    const policy = this.policy();

    this.changePreviewInputs();

    const request = createPreviewRequest(
      policy,
      this.category,
      this.maxRecords,
    );

    if (!request || !policy) {
      this.error.set(
        'Select a category and enter a whole number from 1 to 1,000.',
      );
      return;
    }

    this.perform(
      () => this.api.previewRetention(request),
      response => {
        if (!isBlockedPreview(response, request, policy)) {
          this.error.set('The retention preview could not be verified.');
          return;
        }

        this.previewRequest = { ...request };
        this.preview.set({ ...response });
      },
    );
  }

  recordAuthorization(): void {
    if (!this.canPreview() || this.busy()) return;

    const policy = this.policy();
    const preview = this.preview();
    const original = this.previewRequest;

    if (!policy || !preview || !original) return;

    const current = createPreviewRequest(
      policy,
      this.category,
      this.maxRecords,
    );

    if (
      !current ||
      current.dataCategory !== original.dataCategory ||
      current.maxRecords !== original.maxRecords ||
      current.policyVersion !== original.policyVersion
    ) {
      this.changePreviewInputs();
      this.error.set('Generate a new preview before continuing.');
      return;
    }

    const request = createAuthorizationRequest(
      policy,
      original,
      preview,
      this.reason,
      this.confirmed,
    );

    if (!request) {
      this.error.set(
        'Enter a valid authorization reason and confirm the request.',
      );
      return;
    }

    // Prevent repeated submissions using the same preview.
    this.changePreviewInputs();
    this.run.set(null);

    this.perform(
      () => this.api.createRetentionRun(request),
      result => {
        if (
          result.kind !== 'blocked' ||
          !matchesBlockedAuthorization(
            result.run,
            request,
            preview,
          )
        ) {
          this.error.set(
            'Authorization evidence could not be verified. Do not retry automatically.',
          );
          return;
        }

        this.run.set({ ...result.run });
        this.lookupId = result.run.runId;

        this.message.set(
          'Blocked authorization evidence recorded. No records were processed.',
        );
      },
    );
  }

  lookupRun(): void {
    if (!this.authorized() || this.busy()) return;

    const id = this.lookupId.trim();

    this.run.set(null);

    if (!isPrivacyGuid(id)) {
      this.error.set('Enter a valid retention run ID.');
      return;
    }

    this.perform(
      () => this.api.getRetentionRun(id),
      response => {
        if (
          !isBlockedRun(response) ||
          response.runId.toLowerCase() !== id.toLowerCase()
        ) {
          this.error.set('The retention run could not be verified.');
          return;
        }

        this.run.set({ ...response });
      },
    );
  }

  private errorMessage(error: unknown): string {
    const status = error instanceof HttpErrorResponse
      ? error.status
      : 0;

    switch (status) {
      case 400:
        return 'The retention request is invalid. Reload the policy.';
      case 401:
        return 'Your session has expired. Sign in again.';
      case 403:
        return 'Privacy governance permission is required.';
      case 404:
        return 'The requested retention run is unavailable.';
      case 409:
        return 'The policy or retention state has changed. Reload before continuing.';
      case 429:
        return 'Too many requests. Try again later.';
      default:
        return 'The operation could not be confirmed. Reload before retrying.';
    }
  }
}
