import { Component, inject, signal } from '@angular/core';
import {
  NonNullableFormBuilder, ReactiveFormsModule, Validators
} from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { TimeoutError, finalize } from 'rxjs';
import { AuthService } from '../auth.service';
import { BRAND } from '../../config/brand';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.html',
  styleUrl: './login.scss'
})
export class Login {
  readonly brand = BRAND;
  readonly busy = signal(false);
  readonly error = signal('');
  readonly showPassword = signal(false);

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required]
  });

  submit(): void {
    if (this.busy()) return;

    this.error.set('');
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    this.busy.set(true);
    const { email, password } = this.form.getRawValue();

    this.auth.login(email, password).pipe(
      finalize(() => this.busy.set(false))
    ).subscribe({
      next: () => {
        this.form.controls.password.reset('');
        void this.router.navigateByUrl('/workspace');
      },
      error: (error: unknown) => {
        if (error instanceof TimeoutError) {
          this.error.set(
            'Sign-in timed out. Please try again shortly.'
          );
          return;
        }

        if (error instanceof HttpErrorResponse) {
          const message = error.error?.message;
          if ([502, 503, 504].includes(error.status)) {
            this.error.set('The sign-in service is temporarily unavailable. Please try again shortly.');
            return;
          }

          this.error.set(
            error.status === 0
              ? 'Unable to connect. Please try again shortly.'
              : error.status === 429
                ? 'Too many attempts. Please wait before trying again.'
                : typeof message === 'string'
                  ? message
                  : 'Unable to sign in. Please try again.'
          );
        } else {
          this.error.set('Unable to verify your session. Please try again.');
        }
      }
    });
  }
}
