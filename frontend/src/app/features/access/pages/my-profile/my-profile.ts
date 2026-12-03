import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { finalize } from 'rxjs';

import { ProfileApiService } from '../../services/profile-api.service';
import {
  MyProfileResponse,
  UpdateMyProfileRequest,
} from '../../models/profile.models';
import { fullNameValidator } from '../../models/access.validators';

@Component({
  selector: 'app-my-profile',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe],
  templateUrl: './my-profile.html',
  styleUrl: './my-profile.scss',
})
export class MyProfile {
  private readonly api = inject(ProfileApiService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly profile = signal<MyProfileResponse | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly success = signal('');

  readonly form = this.fb.group({
    fullName: [
      '',
      [
        Validators.required,
        Validators.maxLength(200),
        fullNameValidator,
      ],
    ],
    phoneNumber: [
      '',
      [
        Validators.maxLength(30),
        Validators.pattern(/^[0-9+().\s-]*$/),
      ],
    ],
  });

  constructor() {
    this.loadProfile();
  }

  loadProfile(): void {
    if (this.loading() || this.saving()) {
      return;
    }

    this.loading.set(true);
    this.error.set('');
    this.success.set('');
    this.profile.set(null);

    this.api.getMyProfile().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: (profile) => {
        this.applyProfile(profile);
      },
      error: (failure: HttpErrorResponse) => {
        this.error.set(this.failureMessage(failure));
      },
    });
  }

  hasChanges(): boolean {
    const profile = this.profile();

    if (!profile) {
      return false;
    }

    const values = this.form.getRawValue();

    return (
      values.fullName.trim() !== profile.fullName ||
      values.phoneNumber.trim() !== (profile.phoneNumber ?? '')
    );
  }

  cancelChanges(): void {
    if (this.saving() || this.loading()) {
      return;
    }

    const profile = this.profile();

    if (profile) {
      this.applyProfile(profile);
    }

    this.error.set('');
    this.success.set('');
  }

  save(): void {
    const profile = this.profile();

    if (!profile || this.loading() || this.saving()) {
      return;
    }

    this.error.set('');
    this.success.set('');
    this.form.markAllAsTouched();

    if (this.form.invalid || !this.hasChanges()) {
      return;
    }

    const values = this.form.getRawValue();

    const fullName = values.fullName.trim();
    const phoneNumber = values.phoneNumber.trim();

    const request: UpdateMyProfileRequest = {};

    if (fullName !== profile.fullName) {
      request.fullName = fullName;
    }

    if (phoneNumber !== (profile.phoneNumber ?? '')) {
      if (!phoneNumber) {
        this.error.set(
          'Removing an existing phone number is not currently supported here.',
        );
        return;
      }

      request.phoneNumber = phoneNumber;
    }

    this.saving.set(true);

    this.api.updateMyProfile(request).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: (response) => {
        if (
          !response.success ||
          !response.profile ||
          response.profile.userId !== profile.userId
        ) {
          this.error.set(
            'Your profile could not be updated. Please try again.',
          );
          return;
        }

        this.applyProfile(response.profile);
        this.success.set('Your profile has been updated.');
      },
      error: (failure: HttpErrorResponse) => {
        this.error.set(this.failureMessage(failure));
      },
    });
  }

  roleLabel(role: string): string {
    return role === 'HRManager' ? 'HR Manager' : role;
  }

  initials(name: string): string {
    return name.trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join('') || 'HR';
  }

  private applyProfile(profile: MyProfileResponse): void {
    this.profile.set(profile);

    this.form.reset({
      fullName: profile.fullName,
      phoneNumber: profile.phoneNumber ?? '',
    });
  }

  private failureMessage(failure: HttpErrorResponse): string {
    switch (failure.status) {
      case 0:
        return 'Unable to connect to the server. Please try again.';
      case 400:
        return 'Check your profile information and try again.';
      case 401:
        return 'Your session has expired. Please sign in again.';
      case 403:
        return 'You do not have permission to access this profile.';
      case 404:
        return 'Your account profile is unavailable.';
      case 409:
        return 'Your profile has changed. Reload it before trying again.';
      case 429:
        return 'Too many requests. Please wait before trying again.';
      default:
        return 'The service is temporarily unavailable. Please try again.';
    }
  }
}
