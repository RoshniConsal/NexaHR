import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { Subject, filter, finalize, takeUntil } from 'rxjs';

import { BRAND } from '../../../core/config/brand';
import { ActivationApiService } from './activation-api.service';
import { verificationError, verificationGuid } from './verification-context';

@Component({
  selector: 'app-confirm-application-work-email',
  templateUrl: './confirm-application-work-email.html',
  styleUrl: './verification.scss',
})
export class ConfirmApplicationWorkEmail {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ActivationApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly linkChanged = new Subject<void>();
  private readonly scrubNavigation = {};
  private link: { applicationId: string; token: string } | null = null;

  readonly brand = BRAND;
  readonly state = signal<'invalid' | 'ready' | 'confirming' | 'verified'>('invalid');
  readonly error = signal('');

  constructor() {
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      if (this.router.currentNavigation()?.extras.info === this.scrubNavigation) return;
      this.readLink();
    });
  }

  confirm(): void {
    const link = this.link;
    if (!link || this.state() !== 'ready') return;
    this.state.set('confirming');
    this.error.set('');
    this.api.confirmWorkEmailVerification(link.applicationId, { token: link.token }).pipe(
      takeUntil(this.linkChanged),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        if (this.link === link && this.state() === 'confirming') this.state.set('ready');
      }),
    ).subscribe({
      next: (response) => {
        if (response?.verified === true && verificationGuid(response.applicationId) === link.applicationId) {
          this.link = null;
          this.state.set('verified');
        } else {
          this.error.set('The confirmation could not be verified. Contact HR if the problem continues.');
        }
      },
      error: (error: unknown) => {
        const failure = verificationError(error, true);
        this.error.set(failure.message);
        if (failure.terminal) {
          this.link = null;
          this.state.set('invalid');
        }
      },
    });
  }

  private readLink(): void {
    this.linkChanged.next();
    this.link = null;
    this.error.set('');
    const params = this.route.snapshot.queryParamMap;
    const applicationId = verificationGuid(params.get('applicationId'));
    const token = params.get('token');
    if (applicationId && token?.length === 64 && !/[^a-f0-9]/i.test(token) &&
      params.getAll('applicationId').length === 1 && params.getAll('token').length === 1) {
      this.link = { applicationId, token };
      this.state.set('ready');
    } else {
      this.state.set('invalid');
      this.error.set('This verification link is incomplete or invalid. Open the link from your work email or contact HR.');
    }
    if (params.keys.length) {
      void this.router.navigate([], {
        relativeTo: this.route, queryParams: {}, replaceUrl: true, info: this.scrubNavigation,
      });
    }
  }
}
