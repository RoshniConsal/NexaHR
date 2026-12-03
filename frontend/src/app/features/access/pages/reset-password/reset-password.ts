import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  ActivatedRoute,
  Router,
  RouterLink,
} from '@angular/router';
import { finalize } from 'rxjs';

import { AccessApiService } from '../../services/access-api.service';

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './reset-password.html',
  styleUrl: '../../styles/access-action.scss',
})
export class ResetPassword {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(AccessApiService);
  private readonly destroyRef = inject(DestroyRef);

  private email =
    this.route.snapshot.queryParamMap.get('email') ?? '';

  private token =
    this.route.snapshot.queryParamMap.get('token') ?? '';

  readonly busy = signal(false);
  readonly completed = signal(false);
  readonly error = signal('');
  readonly showPassword = signal(false);
  readonly showConfirmPassword = signal(false);

  readonly validLink = signal(
    this.email.length <= 256 &&
    new FormControl(this.email, [
      Validators.required,
      Validators.email,
    ]).valid &&
    this.token.trim().length > 0 &&
    this.token.length <= 4096,
  );

  readonly form = this.fb.group(
    {
      newPassword: [
        '',
        [
          Validators.required,
          Validators.minLength(8),
          Validators.maxLength(128),
          Validators.pattern(/[A-Z]/),
          Validators.pattern(/[a-z]/),
          Validators.pattern(/[0-9]/),
          Validators.pattern(/[^a-zA-Z0-9]/),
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
      validators: (control) =>
        control.get('newPassword')?.value ===
        control.get('confirmPassword')?.value
          ? null
          : { passwordMismatch: true },
    },
  );

  constructor() {
    if (
      this.route.snapshot.queryParamMap.has('email') ||
      this.route.snapshot.queryParamMap.has('token')
    ) {
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: {
          email: null,
          token: null,
        },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    }

    this.destroyRef.onDestroy(() => {
      this.email = '';
      this.token = '';
      this.form.reset();
    });
  }

  submit(): void {
    if (
      this.busy() ||
      this.completed() ||
      !this.validLink()
    ) {
      return;
    }

    this.error.set('');
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      return;
    }

    const values = this.form.getRawValue();

    this.busy.set(true);

    this.api.resetPassword({
      email: this.email,
      token: this.token,
      newPassword: values.newPassword,
      confirmPassword: values.confirmPassword,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: (response) => {
        if (!response.success) {
          this.rejectRequest();
          return;
        }

        this.email = '';
        this.token = '';
        this.form.reset();
        this.showPassword.set(false);
        this.showConfirmPassword.set(false);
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
          this.rejectRequest();
        }
      },
    });
  }

  private rejectRequest(): void {
    this.error.set(
      'The password could not be reset. Check the password requirements or request a new reset link if this link has expired.',
    );
  }
}
