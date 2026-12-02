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
import {
  FormControl,
  Validators,
} from '@angular/forms';
import { finalize } from 'rxjs';

import { AccessApiService } from '../../services/access-api.service';

@Component({
  selector: 'app-verify-email',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './verify-email.html',
  styleUrl: '../../styles/access-action.scss',
})
export class VerifyEmail {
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

  readonly validLink = signal(
    this.email.length <= 256 &&
    new FormControl(this.email, [
      Validators.required,
      Validators.email,
    ]).valid &&
    this.token.trim().length > 0 &&
    this.token.length <= 4096,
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
  }

  verify(): void {
    if (
      this.busy() ||
      this.completed() ||
      !this.validLink()
    ) {
      return;
    }

    this.error.set('');
    this.busy.set(true);

    this.api.verifyEmail({
      email: this.email,
      token: this.token,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: (response) => {
        if (!response.success) {
          this.rejectLink();
          return;
        }

        this.clearCredentials();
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
          this.rejectLink();
        }
      },
    });
  }

  private rejectLink(): void {
    this.clearCredentials();
    this.validLink.set(false);

    this.error.set(
      'This verification link could not be used. It may be invalid, expired or already used. Request a new link or try signing in.',
    );
  }

  private clearCredentials(): void {
    this.email = '';
    this.token = '';
  }
}
