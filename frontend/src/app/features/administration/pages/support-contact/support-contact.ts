import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import {
  CompanyApiService,
} from '../../services/company-api.service';

import type {
  SupportContactResponse,
} from '../../models/company.models';

@Component({
  selector: 'app-support-contact',
  standalone: true,
  templateUrl: './support-contact.html',
  styleUrl: './support-contact.scss',
})
export class SupportContact {
  private readonly api = inject(CompanyApiService);
  private readonly destroyRef = inject(DestroyRef);

  readonly contact =
    signal<SupportContactResponse | null>(null);

  readonly loading = signal(false);
  readonly error = signal('');

  constructor() {
    this.load();
  }

  load(): void {
    if (this.loading()) {
      return;
    }

    this.loading.set(true);
    this.error.set('');
    this.contact.set(null);

    this.api.getSupportContact()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: response => {
          if (!this.validResponse(response)) {
            this.error.set(
              'Invalid support contact response.',
            );
            return;
          }

          this.contact.set(response);
        },
        error: error => {
          this.error.set(this.errorMessage(error));
        },
      });
  }

  emailLink(email: string | null): string | null {
    if (
      !email ||
      email.length > 256 ||
      !/^[^\s@?&#]+@[^\s@?&#]+\.[^\s@?&#]+$/.test(email)
    ) {
      return null;
    }

    return 'mailto:' + encodeURIComponent(email);
  }

  phoneLink(phone: string | null): string | null {
    if (
      !phone ||
      phone.length > 30 ||
      !/^\+?[0-9().\s-]+$/.test(phone)
    ) {
      return null;
    }

    const normalized = phone.replace(/[().\s-]/g, '');

    if (!/^\+?[0-9]{3,30}$/.test(normalized)) {
      return null;
    }

    return 'tel:' + normalized;
  }

  private validResponse(
    value: SupportContactResponse,
  ): boolean {
    return !!value &&
      typeof value.isConfigured === 'boolean' &&
      (
        value.supportEmail === null ||
        typeof value.supportEmail === 'string'
      ) &&
      (
        value.supportPhone === null ||
        typeof value.supportPhone === 'string'
      ) &&
      typeof value.message === 'string';
  }

  private errorMessage(error: unknown): string {
    const status =
      error instanceof HttpErrorResponse
        ? error.status
        : 0;

    switch (status) {
      case 0:
        return 'Unable to connect. Please check your connection.';
      case 401:
        return 'Your session has expired. Please sign in again.';
      case 403:
        return 'You do not have permission to view support contacts.';
      case 429:
        return 'Too many requests. Please try again shortly.';
      default:
        return 'Unable to load support contacts. Please try again.';
    }
  }
}
