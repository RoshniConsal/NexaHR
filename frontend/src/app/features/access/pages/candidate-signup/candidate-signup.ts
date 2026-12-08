import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { AccessApiService } from '../../services/access-api.service';
import {
  fullNameValidator,
  matchingPasswords,
  passwordStrengthValidator,
} from '../../models/access.validators';

@Component({
  selector: 'app-candidate-signup',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './candidate-signup.html',
  styleUrl: './candidate-signup.scss',
})
export class CandidateSignup {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly api = inject(AccessApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly busy = signal(false);
  readonly completed = signal(false);
  readonly error = signal('');
  readonly successMessage = signal('');
  readonly showPassword = signal(false);
  readonly showConfirmation = signal(false);

  readonly form = this.fb.group(
    {
      fullName: [
        '',
        [
          Validators.required,
          Validators.maxLength(200),
          fullNameValidator,
        ],
      ],
      email: [
        '',
        [
          Validators.required,
          Validators.email,
          Validators.maxLength(256),
        ],
      ],
      password: [
        '',
        [
          Validators.required,
          Validators.minLength(8),
          Validators.maxLength(128),
          passwordStrengthValidator,
        ],
      ],
      confirmPassword: [
        '',
        [
          Validators.required,
          Validators.maxLength(128),
        ],
      ],
    },
    {
      validators: matchingPasswords(
        'password',
        'confirmPassword',
      ),
    },
  );

  submit(): void {
    if (this.busy() || this.completed()) {
      return;
    }

    this.error.set('');
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      return;
    }

    const value = this.form.getRawValue();

    this.busy.set(true);

    this.api.register({
      fullName: value.fullName.trim(),
      email: value.email.trim(),
      password: value.password,
      confirmPassword: value.confirmPassword,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: (response) => {
        if (!response.success) {
          this.error.set(
            'Registration could not be completed. Please check your details.',
          );
          return;
        }

        this.successMessage.set(
          'Your candidate account has been created. Email verification is required before signing in.',
        );

        this.form.controls.password.reset();
        this.form.controls.confirmPassword.reset();

        this.showPassword.set(false);
        this.showConfirmation.set(false);
        this.completed.set(true);
      },
      error: (failure: HttpErrorResponse) => {
        if (failure.status === 0) {
          this.error.set(
            'Unable to connect to the server. Please try again.',
          );
        } else if (failure.status === 429) {
          this.error.set(
            'Too many requests. Please wait before trying again.',
          );
        } else if (failure.status >= 500) {
          this.error.set(
            'The service is temporarily unavailable. Please try again later.',
          );
        } else {
          this.error.set(
            'Registration could not be completed. Please check your details.',
          );
        }
      },
    });
  }
}
