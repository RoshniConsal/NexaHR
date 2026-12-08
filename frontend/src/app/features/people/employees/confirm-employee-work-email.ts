import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { Subject, filter, finalize, takeUntil } from 'rxjs';
import { BRAND } from '../../../core/config/brand';
import { EmployeeApiService } from './employee-api.service';

@Component({
  selector: 'app-confirm-employee-work-email',
  templateUrl: './confirm-employee-work-email.html',
  styleUrl: '../activation/verification.scss',
})
export class ConfirmEmployeeWorkEmail {
  private readonly api = inject(EmployeeApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly linkChanged = new Subject<void>();
  private readonly scrubNavigation = {};
  private link: { token: string } | null = null;

  readonly brand = BRAND;
  readonly state = signal<'invalid' | 'ready' | 'confirming' | 'verified'>('invalid');
  readonly error = signal('');

  constructor() {
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      if (this.router.currentNavigation()?.extras.info !== this.scrubNavigation) this.readLink();
    });
  }

  confirm(): void {
    const link = this.link;
    if (!link || this.state() !== 'ready') return;
    this.state.set('confirming');
    this.error.set('');
    this.api.confirmWorkEmailVerification({ token: link.token }).pipe(
      takeUntil(this.linkChanged),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        if (this.link === link && this.state() === 'confirming') this.state.set('ready');
      }),
    ).subscribe({
      next: (response) => {
        if (response?.success && response.data === true) {
          this.link = null;
          this.state.set('verified');
        } else if (response?.code === 'ValidationError') {
          this.invalidate();
        } else {
          this.error.set('Confirmation could not be verified. Try again or contact HR.');
        }
      },
      error: (error: unknown) => {
        const status = error instanceof HttpErrorResponse ? error.status : undefined;
        switch (status) {
          case 400: this.invalidate(); break;
          case 429: this.error.set('Too many requests. Wait before trying again.'); break;
          case 0: this.error.set('Unable to connect. Check your connection and try again.'); break;
          default: this.error.set('Confirmation could not be verified. Try again or contact HR.');
        }
      },
    });
  }

  private readLink(): void {
    this.linkChanged.next();
    const params = this.route.snapshot.queryParamMap;
    const tokens = params.getAll('token');
    const token = tokens[0];
    if (tokens.length === 1 && token.length === 64 && !/[^0-9a-f]/i.test(token)) {
      this.link = { token };
      this.state.set('ready');
      this.error.set('');
    } else {
      this.invalidate();
    }
    if (params.keys.length) {
      void this.router.navigate([], {
        relativeTo: this.route, queryParams: {}, queryParamsHandling: 'replace',
        replaceUrl: true, info: this.scrubNavigation,
      });
    }
  }

  private invalidate(): void {
    this.link = null;
    this.state.set('invalid');
    this.error.set('This verification link is invalid or is no longer available. Open your latest verification email or contact HR.');
  }
}
