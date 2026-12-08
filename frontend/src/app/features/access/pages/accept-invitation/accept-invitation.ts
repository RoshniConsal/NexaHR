import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  ActivatedRoute,
  Router,
  RouterLink,
} from '@angular/router';

import { finalize } from 'rxjs';

import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';

import { AuthService } from '../../../../core/auth/auth.service';

import {
  fullNameValidator,
  passwordStrengthValidator,
  matchingPasswords,
} from '../../models/access.validators';

import { APP_ROLES } from '../../../../core/auth/auth.models';

import type {
  AppRole,
} from '../../../../core/auth/auth.models';

import {
  InvitationsApiService,
} from '../../../administration/services/invitations-api.service';

import type {
  InvitationPreviewResponse,
  InvitationAcceptanceResponse,
} from '../../../administration/models/invitations.models';

@Component({
  selector: 'app-accept-invitation',
  standalone: true,
  imports: [RouterLink, DatePipe, ReactiveFormsModule],
  templateUrl: './accept-invitation.html',
  styleUrls: [
    './accept-invitation.scss',
  ],
})
export class AcceptInvitation {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(InvitationsApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly fb = inject(NonNullableFormBuilder);
  private readonly auth = inject(AuthService);

  readonly currentProfile = this.auth.profile;

  private token = '';

  readonly securingLink = signal(true);
  readonly saving = signal(false);
  readonly completed = signal(false);
  readonly signInRequired = signal(false);
  readonly existingAccount = signal(false);
  readonly signingIn = signal(false);
  readonly signingOut = signal(false);
  readonly acceptedWithSession = signal(false);

  readonly signInForm = this.fb.group({
    email: ['', [
      Validators.required,
      Validators.email,
      Validators.maxLength(256),
    ]],
    password: ['', [
      Validators.required,
      Validators.maxLength(128),
    ]],
  });
  readonly showPassword = signal(false);
  readonly showConfirmation = signal(false);

  readonly form = this.fb.group({
    fullName: ['', [
      Validators.required,
      fullNameValidator,
    ]],
    password: ['', [
      Validators.required,
      Validators.minLength(8),
      Validators.maxLength(128),
      passwordStrengthValidator,
    ]],
    confirmPassword: ['', [
      Validators.required,
      Validators.maxLength(128),
    ]],
  }, {
    validators: matchingPasswords(
      'password',
      'confirmPassword',
    ),
  });

  readonly loading = signal(false);
  readonly error = signal('');
  readonly validLink = signal(false);

  readonly preview = signal<
    InvitationPreviewResponse | null
  >(null);

  constructor() {
    const tokens =
      this.route.snapshot.queryParamMap.getAll('token');

    const token = tokens.length === 1 ? tokens[0] : '';

    this.token = token;

    this.validLink.set(
      token.length > 0 &&
      token.length <= 256 &&
      token.trim() === token &&
      !/\s/.test(token),
    );

    if (!this.validLink()) {
      this.token = '';
    }

    if (tokens.length > 0) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { token: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      }).then(
        removed => {
          this.securingLink.set(false);

          if (!removed) {
            this.invalidateLink(
              'Unable to secure this invitation link.',
            );
          }
        },
        () => {
          this.securingLink.set(false);
          this.invalidateLink(
            'Unable to secure this invitation link.',
          );
        },
      );
    }

    if (tokens.length === 0) {
      this.securingLink.set(false);
    }

    this.destroyRef.onDestroy(() => {
      this.token = '';
      this.form.reset();
      this.signInForm.reset();
    });
  }

  loadPreview(): void {
    if (
      this.loading() ||
      this.saving() ||
      this.signingIn() ||
      this.signingOut() ||
      this.securingLink() ||
      this.completed() ||
      !this.validLink() ||
      !this.token
    ) {
      return;
    }

    this.loading.set(true);
    this.error.set('');
    this.preview.set(null);

    this.api.preview({
      token: this.token,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: response => {
        if (!this.validLink()) {
          return;
        }

        if (!this.isValidPreview(response)) {
          this.invalidateLink(
            'This invitation is invalid or unavailable.',
          );

          return;
        }

        this.preview.set(response);
      },
      error: error => {
        if (!this.validLink()) {
          return;
        }

        this.handlePreviewError(error);
      },
    });
  }

  submitNewAccount(): void {
    if (
      this.saving() ||
      this.loading() ||
      this.securingLink() ||
      this.completed() ||
      this.signInRequired() ||
      this.existingAccount() ||
      this.signingIn() ||
      this.signingOut() ||
      !this.validLink() ||
      !this.token
    ) {
      return;
    }

    this.error.set('');

    if (this.currentProfile()) {
      this.error.set(
        'An account is already signed in.',
      );
      return;
    }

    const invitation = this.preview();

    if (!invitation || !this.isValidPreview(invitation)) {
      this.invalidateLink(
        'This invitation is expired or unavailable.',
      );
      return;
    }

    this.form.markAllAsTouched();

    if (this.form.invalid) {
      this.error.set(
        'Please check your name and password details.',
      );
      return;
    }

    const values = this.form.getRawValue();

    this.saving.set(true);

    this.api.accept({
      token: this.token,
      fullName: values.fullName.trim(),
      password: values.password,
      confirmPassword: values.confirmPassword,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.saving.set(false);
        this.clearPasswords();
      }),
    ).subscribe({
      next: response => {
        this.completeAcceptance(
          response,
          invitation.role,
        );
      },
      error: error => {
        this.handleAcceptanceError(error);
      },
    });
  }

  private readyForAcceptance(): boolean {
    if (
      this.loading() ||
      this.saving() ||
      this.signingIn() ||
      this.signingOut() ||
      this.securingLink() ||
      this.completed() ||
      !this.validLink() ||
      !this.token
    ) {
      return false;
    }

    const invitation = this.preview();

    if (!invitation || !this.isValidPreview(invitation)) {
      this.invalidateLink(
        'This invitation is expired or unavailable.',
      );
      return false;
    }

    return true;
  }

  chooseExistingAccount(): void {
    if (!this.readyForAcceptance() || this.currentProfile()) {
      return;
    }

    this.form.reset();
    this.clearPasswords();
    this.error.set('');
    this.existingAccount.set(true);
  }

  chooseNewAccount(): void {
    if (
      !this.readyForAcceptance() ||
      this.currentProfile() ||
      this.signInRequired()
    ) {
      return;
    }

    this.signInForm.reset();
    this.existingAccount.set(false);
    this.error.set('');
  }

  submitSignIn(): void {
    if (
      !this.readyForAcceptance() ||
      this.currentProfile() ||
      (!this.existingAccount() && !this.signInRequired())
    ) {
      return;
    }

    this.error.set('');
    this.signInForm.markAllAsTouched();

    if (this.signInForm.invalid) {
      this.error.set(
        'Enter your existing account email and password.',
      );
      return;
    }

    const { email, password } =
      this.signInForm.getRawValue();

    this.signingIn.set(true);

    this.auth.login(email.trim(), password).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.signingIn.set(false);
        this.signInForm.controls.password.reset();
      }),
    ).subscribe({
      next: profile => {
        this.signInForm.reset();

        if (
          !profile.isActive ||
          !profile.emailConfirmed ||
          this.currentProfile()?.userId !== profile.userId
        ) {
          this.error.set(
            'Unable to verify the signed-in account.',
          );
          return;
        }

        if (profile.role !== this.preview()?.role) {
          this.error.set(
            'The signed-in account does not have the invited role.',
          );
        }
      },
      error: error => {
        this.error.set(
          error instanceof HttpErrorResponse &&
          error.status === 429
            ? 'Too many sign-in attempts. Try again later.'
            : error instanceof HttpErrorResponse &&
              error.status === 0
              ? 'Unable to connect. Please try again.'
              : 'Unable to sign in. Check your account details.',
        );
      },
    });
  }

  signOutForInvitation(): void {
    if (
      !this.readyForAcceptance() ||
      !this.currentProfile()
    ) {
      return;
    }

    this.error.set('');
    this.signingOut.set(true);

    this.auth.logout().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.signingOut.set(false)),
    ).subscribe({
      next: () => {
        this.existingAccount.set(true);
        this.signInForm.reset();
      },
      error: () => {
        this.existingAccount.set(true);
        this.error.set(
          'Server sign-out could not be confirmed. Sign in with the invited account.',
        );
      },
    });
  }

  submitExistingAccount(): void {
    if (!this.readyForAcceptance()) {
      return;
    }

    const profile = this.currentProfile();
    const invitation = this.preview();

    this.error.set('');

    if (
      !profile ||
      !profile.isActive ||
      !profile.emailConfirmed ||
      !invitation ||
      profile.role !== invitation.role
    ) {
      this.error.set(
        'Sign in using an active, verified account with the invited role.',
      );
      return;
    }

    this.saving.set(true);

    this.api.accept({
      token: this.token,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: response => {
        if (
          response?.success !== true ||
          response.userId !== profile.userId ||
          this.currentProfile()?.userId !== profile.userId
        ) {
          this.invalidateLink(
            'Acceptance could not be confirmed for this account.',
          );
          return;
        }

        this.acceptedWithSession.set(true);

        this.completeAcceptance(
          response,
          invitation.role,
        );
      },
      error: error => {
        if (
          error instanceof HttpErrorResponse &&
          error.status === 403 &&
          error.error?.code === 'identity_mismatch'
        ) {
          this.error.set(
            'This invitation belongs to a different account. Sign out and use the invited email address.',
          );
          return;
        }

        if (
          error instanceof HttpErrorResponse &&
          error.status === 401
        ) {
          this.error.set(
            'Your session could not be verified. Sign out and sign in again.',
          );
          return;
        }

        if (!(error instanceof HttpErrorResponse)) {
          this.error.set(
            'Your session is unavailable. Sign in again.',
          );
          this.existingAccount.set(true);
          return;
        }

        this.handleAcceptanceError(error);
      },
    });
  }

  private completeAcceptance(
    response: InvitationAcceptanceResponse,
    expectedRole: AppRole | null,
  ): void {
    if (
      response?.success !== true ||
      !response.userId ||
      !response.invitationId ||
      response.role !== expectedRole ||
      !response.acceptedAtUtc ||
      !Number.isFinite(
        Date.parse(response.acceptedAtUtc),
      )
    ) {
      this.invalidateLink(
        'Acceptance could not be confirmed. Contact HR or try signing in.',
      );
      return;
    }

    this.token = '';
    this.form.reset();
    this.signInForm.reset();
    this.clearPasswords();
    this.preview.set(null);
    this.validLink.set(false);
    this.signInRequired.set(false);
    this.error.set('');
    this.completed.set(true);
  }

  private clearPasswords(): void {
    this.form.controls.password.reset();
    this.form.controls.confirmPassword.reset();
    this.showPassword.set(false);
    this.showConfirmation.set(false);
  }

  private handleAcceptanceError(error: unknown): void {
    if (error instanceof HttpErrorResponse) {
      const code = error.error?.code;

      if (
        error.status === 401 &&
        code === 'sign_in_required'
      ) {
        this.signInRequired.set(true);
        this.existingAccount.set(true);
        this.error.set(
          'An existing account must sign in before accepting this invitation.',
        );
        return;
      }

      if (error.status === 0) {
        this.error.set(
          'The result could not be confirmed. Check your connection before trying again.',
        );
        return;
      }

      if (error.status === 429) {
        this.error.set(
          'Too many requests. Please try again later.',
        );
        return;
      }

      if (error.status >= 500) {
        this.error.set(
          'The result could not be confirmed. Please try again later or contact HR.',
        );
        return;
      }

      if (
        error.status === 400 &&
        (
          code === 'credentials_required' ||
          code === 'creation_failed'
        )
      ) {
        this.error.set(
          'Unable to create the account. Check the password requirements.',
        );
        return;
      }
    }

    this.invalidateLink(
      'Unable to accept this invitation. Contact your HR administrator.',
    );
  }

  roleLabel(role: AppRole | null): string {
    if (role === 'HRManager') {
      return 'HR Manager';
    }

    return role ?? 'Unavailable';
  }

  private isValidPreview(
    response: InvitationPreviewResponse,
  ): boolean {
    return (
      response?.isValid === true &&
      typeof response.maskedEmail === 'string' &&
      response.maskedEmail.trim().length > 0 &&
      APP_ROLES.some(role => role === response.role) &&
      typeof response.expiresAtUtc === 'string' &&
      Number.isFinite(Date.parse(response.expiresAtUtc)) &&
      Date.parse(response.expiresAtUtc) > Date.now()
    );
  }

  private handlePreviewError(error: unknown): void {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        this.error.set(
          'Unable to connect. Please try again.',
        );

        return;
      }

      if (error.status === 429) {
        this.error.set(
          'Too many requests. Please try again later.',
        );

        return;
      }

      if (error.status >= 500) {
        this.error.set(
          'The service is temporarily unavailable.',
        );

        return;
      }
    }

    this.invalidateLink(
      'This invitation is invalid, expired or unavailable.',
    );
  }

  private invalidateLink(message: string): void {
    this.token = '';
    this.form.reset();
    this.signInForm.reset();
    this.clearPasswords();
    this.signInRequired.set(false);
    this.validLink.set(false);
    this.preview.set(null);
    this.error.set(message);
  }
}
