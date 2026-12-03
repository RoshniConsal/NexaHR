import { HttpErrorResponse } from '@angular/common/http';
import { Directive, effect, inject, signal } from '@angular/core';
import { Observable, Subscription, timeout } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { requestError } from './matching.validation';

@Directive()
export abstract class RecruitmentSession {
  private readonly auth = inject(AuthService);
  protected readonly actor = this.auth.profile();
  private requests = new Subscription();
  readonly accessError = signal('');

  constructor() {
    effect(() => {
      if (!this.hasSession()) {
        this.cancelRequests();
        this.clearPrivateState();
      }
    });
  }

  hasSession(): boolean {
    const profile = this.auth.profile();
    return (
      this.auth.isAuthenticated() &&
      profile !== null &&
      profile === this.actor &&
      profile.role === 'HRManager' &&
      profile.isActive &&
      profile.emailConfirmed &&
      !this.accessError()
    );
  }

  protected cancelRequests(): void {
    this.requests.unsubscribe();
    this.requests = new Subscription();
  }

  protected watch<T>(
    source: Observable<T>,
    next: (value: T) => void,
    fail: (error: unknown) => void,
  ): Subscription {
    const requests = this.requests;
    const current = () => !requests.closed && this.hasSession();
    const request = source.pipe(timeout(15_000)).subscribe({
      next: (value) => {
        if (current()) next(value);
      },
      error: (error: unknown) => {
        if (requests.closed) return;
        if (error instanceof HttpErrorResponse && [401, 403].includes(error.status)) {
          this.accessError.set(requestError(error, 'Access is unavailable.'));
          this.cancelRequests();
          this.clearPrivateState();
        } else if (current()) {
          fail(error);
        }
      },
    });
    requests.add(request);
    return request;
  }

  protected abstract clearPrivateState(): void;
}
