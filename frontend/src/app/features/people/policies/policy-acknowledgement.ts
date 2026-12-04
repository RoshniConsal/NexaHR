import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { PolicyApiService } from './policy-api.service';
import { PolicyVersion } from './policy.models';

@Component({
  selector: 'app-policy-acknowledgement',
  imports: [ReactiveFormsModule],
  styleUrl: './policies.scss',
  templateUrl: './policy-acknowledgement.html',
})
export class PolicyAcknowledgement {
  private readonly auth = inject(AuthService);
  private readonly api = inject(PolicyApiService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly feedback = viewChild<ElementRef<HTMLElement>>('feedback');

  readonly version = input.required<PolicyVersion>();
  readonly canSubmit = input.required<(version: PolicyVersion) => boolean>();
  readonly replay = input(false);
  readonly reopen = output<void>();
  readonly saved = output<void>();
  readonly reviewing = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly reloadRequired = signal(false);
  readonly confirmed = new FormControl(false, { nonNullable: true });

  review(): void {
    if (!this.allowed() || this.busy() || this.reloadRequired()) return;
    this.confirmed.reset();
    this.error.set('');
    this.reviewing.set(true);
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }

  cancel(): void {
    this.reviewing.set(false);
    this.error.set('');
    this.confirmed.reset();
    afterNextRender(() => this.trigger()?.nativeElement.focus(), { injector: this.injector });
  }

  submit(): void {
    if (!this.allowed() || this.busy() || this.reloadRequired() || !this.reviewing()) return;
    if (!this.confirmed.value) {
      this.report('Confirm that you have read this exact version before continuing.');
      return;
    }
    const user = this.auth.profile();
    const selected = this.version();
    this.error.set('');
    this.busy.set(true);
    this.api.acknowledge(selected.policyId, selected.version).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: (result) => {
        if (!this.matches(user, selected)) return;
        if (!result?.success) this.failure(result?.code);
        else if (result.data?.policyId === selected.policyId && result.data.version === selected.version &&
                 Number.isFinite(Date.parse(result.data.acknowledgedAtUtc))) this.saved.emit();
        else this.failure(undefined);
      },
      error: (error: unknown) => {
        if (this.matches(user, selected)) this.failure(error instanceof HttpErrorResponse ? error.status : undefined);
      },
    });
  }

  private allowed(): boolean {
    const user = this.auth.profile();
    const version = this.version();
    return !!user?.isActive && user.emailConfirmed && (user.role === 'Employee' || user.role === 'HRManager') &&
      version.requiresAcknowledgement && (!version.isAcknowledged || this.replay()) && this.canSubmit()(version);
  }

  private matches(user: ReturnType<AuthService['profile']>, selected: PolicyVersion): boolean {
    return this.auth.profile() === user && this.version() === selected && this.allowed();
  }

  private failure(status: unknown): void {
    this.reloadRequired.set(true);
    switch (status) {
      case 401:
        this.report('Sign in again to acknowledge this policy.');
        break;
      case 403:
      case 'Forbidden':
        this.report('Your account is not eligible to acknowledge this version or access has changed.');
        break;
      case 404:
      case 'NotFound':
        this.report('This exact policy version is unavailable. Reopen it to check access.');
        break;
      case 409:
      case 'Conflict':
        this.report('The acknowledgement could not proceed. Reopen this exact version and review the current acknowledgement status.');
        break;
      case 400:
      case 'ValidationError':
        this.report('The server rejected this acknowledgement. Reopen the exact version before reviewing it again.');
        break;
      default:
        this.report('The result could not be confirmed. Reopen this exact version to check whether the acknowledgement was recorded.');
    }
  }

  private report(message: string): void {
    this.error.set(message);
    afterNextRender(() => this.feedback()?.nativeElement.focus(), { injector: this.injector });
  }
}
