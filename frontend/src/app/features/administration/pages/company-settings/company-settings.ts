import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import { AuthService } from '../../../../core/auth/auth.service';

import {
  CompanyApiService,
} from '../../services/company-api.service';

import type {
  CompanySettingsResponse,
} from '../../models/company.models';

@Component({
  selector: 'app-company-settings',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './company-settings.html',
  styleUrl: './company-settings.scss',
})
export class CompanySettings {
  private readonly api = inject(CompanyApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly settings =
    signal<CompanySettingsResponse | null>(null);

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly editing = signal(false);
  readonly refreshRequired = signal(false);
  readonly error = signal('');
  readonly success = signal('');

  readonly form = this.fb.group({
    companyName: [
      '',
      [
        Validators.required,
        Validators.minLength(2),
        Validators.maxLength(200),
      ],
    ],
    supportEmail: [
      '',
      [
        Validators.email,
        Validators.maxLength(256),
      ],
    ],
    supportPhone: [
      '',
      Validators.maxLength(30),
    ],
  });

  constructor() {
    this.load();
  }

  canEdit(): boolean {
    const profile = this.auth.profile();

    return !!profile &&
      profile.role === 'HRManager' &&
      profile.isActive &&
      profile.emailConfirmed;
  }

  load(): void {
    if (this.loading() || this.saving()) {
      return;
    }

    this.loading.set(true);
    this.editing.set(false);
    this.settings.set(null);
    this.error.set('');
    this.success.set('');

    this.api.getSettings()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: response => {
          if (!this.validSettings(response)) {
            this.error.set(
              'Invalid company settings response.',
            );
            this.refreshRequired.set(true);
            return;
          }

          this.settings.set(response);
          this.populateForm(response);
          this.refreshRequired.set(false);
        },
        error: error => {
          this.error.set(this.errorMessage(error));
          this.refreshRequired.set(true);
        },
      });
  }

  beginEdit(): void {
    const settings = this.settings();

    if (
      !this.canEdit() ||
      !settings ||
      this.loading() ||
      this.saving() ||
      this.refreshRequired()
    ) {
      return;
    }

    this.populateForm(settings);
    this.error.set('');
    this.success.set('');
    this.editing.set(true);
  }

  cancel(): void {
    if (this.saving()) {
      return;
    }

    const settings = this.settings();

    if (settings) {
      this.populateForm(settings);
    }

    this.editing.set(false);
    this.error.set('');
  }

  submit(): void {
    const current = this.settings();

    if (
      !current ||
      !this.canEdit() ||
      !this.editing() ||
      this.loading() ||
      this.saving() ||
      this.refreshRequired()
    ) {
      return;
    }

    this.error.set('');
    this.success.set('');

    this.form.markAllAsTouched();

    const values = this.form.getRawValue();

    const companyName = values.companyName.trim();
    const supportEmail =
      values.supportEmail.trim() || null;
    const supportPhone =
      values.supportPhone.trim() || null;

    if (
      this.form.invalid ||
      companyName.length < 2 ||
      companyName.length > 200
    ) {
      this.error.set(
        'Please correct the highlighted fields.',
      );
      return;
    }

    if (
      current.isConfigured &&
      !this.validRowVersion(current.rowVersion)
    ) {
      this.refreshRequired.set(true);
      this.error.set(
        'Reload settings before making changes.',
      );
      return;
    }

    if (
      current.isConfigured &&
      companyName === current.companyName &&
      supportEmail === current.supportEmail &&
      supportPhone === current.supportPhone
    ) {
      this.error.set('No changes to save.');
      return;
    }

    const actorId = this.auth.profile()?.userId;

    if (!actorId) {
      return;
    }

    this.saving.set(true);

    this.api.updateSettings({
      companyName,
      supportEmail,
      supportPhone,
      rowVersion: current.rowVersion,
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: response => {
          if (
            !this.canEdit() ||
            this.auth.profile()?.userId !== actorId
          ) {
            this.requireReload(
              'Your session has changed. Reload settings.',
            );
            return;
          }

          const updated = response?.settings;

          if (
            response?.success !== true ||
            !updated ||
            !this.validSettings(updated) ||
            !updated.isConfigured ||
            !this.validRowVersion(updated.rowVersion) ||
            updated.companyName !== companyName ||
            updated.supportEmail !== supportEmail ||
            updated.supportPhone !== supportPhone
          ) {
            this.requireReload(
              'The update could not be confirmed. Reload settings.',
            );
            return;
          }

          this.settings.set(updated);
          this.populateForm(updated);
          this.editing.set(false);

          this.success.set(
            'Company settings saved successfully.',
          );
        },
        error: error => {
          const status =
            error instanceof HttpErrorResponse
              ? error.status
              : 0;

          if (
            status === 409 ||
            status === 401 ||
            status === 403 ||
            status === 0 ||
            status >= 500
          ) {
            this.requireReload(
              this.errorMessage(error),
            );
            return;
          }

          this.error.set(this.errorMessage(error));
        },
      });
  }

  private populateForm(
    settings: CompanySettingsResponse,
  ): void {
    this.form.reset({
      companyName: settings.companyName ?? '',
      supportEmail: settings.supportEmail ?? '',
      supportPhone: settings.supportPhone ?? '',
    });
  }

  private validSettings(
    value: CompanySettingsResponse,
  ): boolean {
    if (
      !value ||
      typeof value.isConfigured !== 'boolean' ||
      value.businessTimeZone !== 'Asia/Colombo'
    ) {
      return false;
    }

    const optionalString = (item: unknown): boolean =>
      item === null || typeof item === 'string';

    if (
      !optionalString(value.companyName) ||
      !optionalString(value.supportEmail) ||
      !optionalString(value.supportPhone) ||
      !optionalString(value.updatedAtUtc) ||
      !optionalString(value.rowVersion)
    ) {
      return false;
    }

    if (
      value.updatedAtUtc !== null &&
      !Number.isFinite(Date.parse(value.updatedAtUtc))
    ) {
      return false;
    }

    if (value.isConfigured) {
      if (
        typeof value.companyName !== 'string' ||
        value.companyName.trim().length < 2 ||
        value.companyName.length > 200
      ) {
        return false;
      }

      if (this.canEdit()) {
        return this.validRowVersion(value.rowVersion);
      }

      // Read-only roles do not receive concurrency metadata.
      return value.rowVersion === null &&
        value.updatedAtUtc === null;
    }

    return value.rowVersion === null;
  }

  private validRowVersion(
    value: string | null,
  ): boolean {
    if (
      typeof value !== 'string' ||
      !/^[A-Za-z0-9+/]{11}=$/.test(value)
    ) {
      return false;
    }

    try {
      const decoded = atob(value);

      return decoded.length === 8 &&
        btoa(decoded) === value;
    } catch {
      return false;
    }
  }

  private requireReload(message: string): void {
    this.refreshRequired.set(true);
    this.editing.set(false);
    this.error.set(message);
  }

  private errorMessage(error: unknown): string {
    const status =
      error instanceof HttpErrorResponse
        ? error.status
        : 0;

    switch (status) {
      case 0:
        return 'Unable to connect. Reload settings before retrying.';
      case 400:
        return 'The supplied settings are invalid. Check your input.';
      case 401:
        return 'Your session has expired. Please sign in again.';
      case 403:
        return 'You do not have permission to perform this action.';
      case 409:
        return 'Settings have changed. Reload before editing again.';
      case 429:
        return 'Too many requests. Please try again shortly.';
      default:
        return 'Unable to complete the request. Please try again.';
    }
  }
}
