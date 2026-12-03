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
  LegalHoldResponse,
} from '../../models/privacy.models';

import {
  PrivacyApiService,
} from '../../services/privacy-api.service';

import {
  LEGAL_HOLD_SCOPES,
  createLegalHoldRequest,
  updateLegalHoldRequest,
  releaseLegalHoldRequest,
  matchesCreatedHold,
  matchesUpdatedHold,
  matchesReleasedHold,
} from './legal-hold-validation';

@Component({
  selector: 'app-legal-holds',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './legal-holds.html',
  styleUrl: './legal-holds.scss',
})
export class LegalHolds {
  private readonly auth = inject(AuthService);
  private readonly api = inject(PrivacyApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly owner = signal<UserProfile | null>(null);
  private readonly governance = signal(false);

  private generation = 0;

  readonly hold = signal<LegalHoldResponse | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');

  readonly scopes = LEGAL_HOLD_SCOPES;

  subjectId = '';
  scope = '';
  reason = '';
  confirmed = false;

  releaseReason = '';
  releaseConfirmed = false;

  readonly authorized = computed(() => {
    const actor = this.auth.profile();

    return actor !== null &&
      actor === this.owner() &&
      actor.role === 'HRManager' &&
      actor.isActive &&
      actor.emailConfirmed &&
      this.governance();
  });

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
    this.governance.set(false);
    this.hold.set(null);
    this.busy.set(false);
    this.error.set('');
    this.message.set('');

    this.subjectId = '';
    this.scope = '';
    this.reason = '';
    this.confirmed = false;
    this.releaseReason = '';
    this.releaseConfirmed = false;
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
      this.error.set(
        'Privacy governance permission is required.',
      );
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
          this.error.set(
            'Privacy governance access is unavailable.',
          );
          return;
        }

        this.governance.set(true);
      },
    );
  }

  resetConfirmation(): void {
    this.confirmed = false;
    this.releaseConfirmed = false;
    this.error.set('');
    this.message.set('');
  }

  startNew(): void {
    if (!this.authorized() || this.busy()) return;

    this.hold.set(null);
    this.subjectId = '';
    this.scope = '';
    this.reason = '';
    this.releaseReason = '';

    this.resetConfirmation();
  }

  saveHold(): void {
    if (!this.authorized() || this.busy()) return;

    const previous = this.hold();
    const subjectId = this.subjectId.trim();

    if (previous && !previous.isActive) {
      this.error.set(
        'Start a new request before placing another hold.',
      );
      return;
    }

    const request = previous
      ? updateLegalHoldRequest(
          previous,
          subjectId,
          this.scope,
          this.reason,
          this.confirmed,
        )
      : createLegalHoldRequest(
          subjectId,
          this.scope,
          this.reason,
          this.confirmed,
        );

    if (!request) {
      this.error.set(
        'Enter a valid subject ID, scope and reason, then confirm.',
      );
      return;
    }

    this.confirmed = false;
    this.releaseConfirmed = false;
    this.releaseReason = '';

    // Do not reuse an old RowVersion after an uncertain result.
    this.hold.set(null);

    this.perform(
      () => this.api.upsertLegalHold(subjectId, request),
      response => {
        const valid = previous
          ? matchesUpdatedHold(previous, response, request)
          : matchesCreatedHold(response, subjectId, request);

        if (!valid) {
          this.clear();
          this.error.set(
            'Legal hold outcome could not be verified. Do not retry automatically.',
          );
          return;
        }

        this.hold.set({ ...response });
        this.subjectId = response.subjectId;
        this.scope = response.scope;
        this.reason = '';

        this.message.set(
          previous
            ? 'Legal hold update confirmed.'
            : 'Active legal hold confirmed.',
        );
      },
    );
  }

  releaseHold(): void {
    if (!this.authorized() || this.busy()) return;

    const previous = this.hold();

    if (!previous || !previous.isActive) return;

    const request = releaseLegalHoldRequest(
      previous,
      previous.subjectId,
      this.releaseReason,
      this.releaseConfirmed,
    );

    if (!request) {
      this.error.set(
        'Enter a valid release reason and confirm the release.',
      );
      return;
    }

    this.releaseConfirmed = false;
    this.confirmed = false;
    this.hold.set(null);

    this.perform(
      () => this.api.releaseLegalHold(
        previous.subjectId,
        request,
      ),
      response => {
        if (
          !matchesReleasedHold(previous, response, request)
        ) {
          this.clear();
          this.error.set(
            'Release outcome could not be verified. Do not retry automatically.',
          );
          return;
        }

        this.hold.set({ ...response });
        this.reason = '';
        this.releaseReason = '';

        this.message.set(
          'Legal hold release confirmed. No data deletion was requested.',
        );
      },
    );
  }

  private errorMessage(error: unknown): string {
    const status = error instanceof HttpErrorResponse
      ? error.status
      : 0;

    switch (status) {
      case 400:
        return 'The legal hold request is invalid.';
      case 401:
        return 'Your session has expired. Sign in again.';
      case 403:
        return 'Privacy governance permission is required.';
      case 404:
        return 'The subject or legal hold is unavailable.';
      case 409:
        return 'The legal hold state has changed or conflicts with an existing hold. Obtain verified current evidence before continuing.';
      case 429:
        return 'Too many requests. Try again later.';
      default:
        return 'The operation could not be confirmed. Do not retry automatically.';
    }
  }
}
