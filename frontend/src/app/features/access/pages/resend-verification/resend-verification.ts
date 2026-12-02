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

@Component({
  selector: 'app-resend-verification',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './resend-verification.html',
  styleUrl: '../../styles/access-action.scss',
})
export class ResendVerification {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly api = inject(AccessApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly busy = signal(false);
  readonly completed = signal(false);
  readonly error = signal('');

  readonly form = this.fb.group({
    email: [
      '',
      [
        Validators.required,
        Validators.email,
        Validators.maxLength(256),
      ],
    ],
  });

  submit(): void {
    if (this.busy() || this.completed()) {
      return;
    }

    this.error.set('');
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      return;
    }

    this.busy.set(true);

    this.api.resendVerification({
      email: this.form.controls.email.value.trim(),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: (response) => {
        if (!response.success) {
          this.error.set(
            'The request could not be completed. Please try again.',
          );
          return;
        }

        this.form.reset();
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
        } else {
          this.error.set(
            'The request could not be completed. Please try again later.',
          );
        }
      },
    });
  }
}
