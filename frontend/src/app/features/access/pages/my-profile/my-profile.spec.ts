import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { of, Subject, throwError } from 'rxjs';

import { MyProfile } from './my-profile';
import { ProfileApiService } from '../../services/profile-api.service';

import {
  MyProfileResponse,
  UpdateMyProfileResponse,
} from '../../models/profile.models';

describe('MyProfile', () => {
  let fixture: ComponentFixture<MyProfile>;
  let component: MyProfile;

  const profile: MyProfileResponse = {
    userId: 'profile-test-user',
    fullName: 'Example User',
    email: 'example@example.test',
    phoneNumber: '+94770000000',
    role: 'Candidate',
    emailConfirmed: true,
    isActive: true,
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: null,
  };

  const updated: MyProfileResponse = {
    ...profile,
    fullName: 'Updated User',
    updatedAtUtc: '2026-01-02T00:00:00Z',
  };

  const response: UpdateMyProfileResponse = {
    success: true,
    message: 'Profile updated successfully.',
    profile: updated,
    errors: [],
  };

  const api = {
    getMyProfile: vi.fn(),
    updateMyProfile: vi.fn(),
  };

  function createComponent(): void {
    fixture = TestBed.createComponent(MyProfile);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function failure(status: number): HttpErrorResponse {
    return new HttpErrorResponse({ status });
  }

  beforeEach(async () => {
    api.getMyProfile.mockReset();
    api.updateMyProfile.mockReset();

    api.getMyProfile.mockReturnValue(of(profile));
    api.updateMyProfile.mockReturnValue(of(response));

    await TestBed.configureTestingModule({
      imports: [MyProfile],
      providers: [
        {
          provide: ProfileApiService,
          useValue: api,
        },
      ],
    }).compileComponents();
  });

  it('creates the profile component', () => {
    createComponent();

    expect(component).toBeTruthy();
  });

  it('loads the authenticated profile on creation', () => {
    createComponent();

    expect(api.getMyProfile).toHaveBeenCalledTimes(1);
    expect(component.profile()).toEqual(profile);
    expect(component.loading()).toBe(false);
  });

  it('displays the profile loading state', () => {
    const pending = new Subject<MyProfileResponse>();

    api.getMyProfile.mockReturnValue(pending);

    createComponent();

    expect(component.loading()).toBe(true);
    expect(fixture.nativeElement.textContent)
      .toContain('Loading your profile');

    pending.next(profile);
    pending.complete();

    fixture.detectChanges();

    expect(component.loading()).toBe(false);
    expect(component.profile()).toEqual(profile);
  });

  it('populates editable fields from the backend', () => {
    createComponent();

    expect(component.form.getRawValue()).toEqual({
      fullName: profile.fullName,
      phoneNumber: profile.phoneNumber,
    });
  });

  it('renders read-only account information', () => {
    createComponent();

    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain(profile.email);
    expect(element.textContent).toContain('Candidate');
    expect(element.textContent).toContain('Verified');
    expect(element.textContent).toContain('Active');

    expect(element.querySelectorAll('input').length).toBe(2);
  });

  it('disables save when there are no changes', () => {
    createComponent();

    const button = fixture.nativeElement.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement;

    expect(component.hasChanges()).toBe(false);
    expect(button.disabled).toBe(true);

    component.save();

    expect(api.updateMyProfile).not.toHaveBeenCalled();
  });

  it('rejects a full name shorter than two characters', () => {
    createComponent();

    component.form.controls.fullName.setValue('A');
    component.save();

    expect(component.form.invalid).toBe(true);
    expect(api.updateMyProfile).not.toHaveBeenCalled();
  });

  it('rejects a whitespace-only full name', () => {
    createComponent();

    component.form.controls.fullName.setValue('   ');
    component.save();

    expect(component.form.invalid).toBe(true);
    expect(api.updateMyProfile).not.toHaveBeenCalled();
  });

  it('rejects a full name exceeding 200 characters', () => {
    createComponent();

    component.form.controls.fullName.setValue(
      'A'.repeat(201),
    );

    component.save();

    expect(component.form.invalid).toBe(true);
    expect(api.updateMyProfile).not.toHaveBeenCalled();
  });

  it('rejects invalid phone characters', () => {
    createComponent();

    component.form.controls.phoneNumber.setValue(
      'invalid-phone',
    );

    component.save();

    expect(component.form.invalid).toBe(true);
    expect(api.updateMyProfile).not.toHaveBeenCalled();
  });

  it('rejects phone numbers exceeding 30 characters', () => {
    createComponent();

    component.form.controls.phoneNumber.setValue(
      '1'.repeat(31),
    );

    component.save();

    expect(component.form.invalid).toBe(true);
    expect(api.updateMyProfile).not.toHaveBeenCalled();
  });

  it('blocks unsupported phone number removal', () => {
    createComponent();

    component.form.controls.phoneNumber.setValue('');
    component.save();

    expect(component.error()).toContain(
      'Removing an existing phone number',
    );

    expect(api.updateMyProfile).not.toHaveBeenCalled();
  });

  it('restores original values when changes are cancelled', () => {
    createComponent();

    component.form.controls.fullName.setValue('Changed User');
    component.form.controls.phoneNumber.setValue('+94110000000');

    expect(component.hasChanges()).toBe(true);

    component.cancelChanges();

    expect(component.form.getRawValue()).toEqual({
      fullName: profile.fullName,
      phoneNumber: profile.phoneNumber,
    });

    expect(component.hasChanges()).toBe(false);
  });

  it('sends only the changed full name', () => {
    createComponent();

    component.form.controls.fullName.setValue(
      '  Updated User  ',
    );

    component.save();

    expect(api.updateMyProfile).toHaveBeenCalledWith({
      fullName: 'Updated User',
    });
  });

  it('sends only the changed phone number', () => {
    createComponent();

    const phoneNumber = '+94110000000';

    api.updateMyProfile.mockReturnValue(of({
      ...response,
      profile: { ...profile, phoneNumber },
    }));

    component.form.controls.phoneNumber.setValue(phoneNumber);
    component.save();

    expect(api.updateMyProfile).toHaveBeenCalledWith({
      phoneNumber,
    });

    expect(component.profile()?.phoneNumber).toBe(phoneNumber);
  });

  it('supports updating both editable fields', () => {
    createComponent();

    component.form.controls.fullName.setValue('Updated User');
    component.form.controls.phoneNumber.setValue('+94110000000');

    component.save();

    expect(api.updateMyProfile).toHaveBeenCalledWith({
      fullName: 'Updated User',
      phoneNumber: '+94110000000',
    });
  });

  it('uses the returned backend profile after a successful update', () => {
    createComponent();

    component.form.controls.fullName.setValue('Updated User');
    component.save();

    expect(component.profile()).toEqual(updated);
    expect(component.success()).toContain('updated');
    expect(component.hasChanges()).toBe(false);
    expect(component.saving()).toBe(false);
  });

  it('does not display success for a rejected response', () => {
    api.updateMyProfile.mockReturnValue(of({
      success: false,
      message: 'Rejected',
      profile: null,
      errors: [],
    }));

    createComponent();

    component.form.controls.fullName.setValue('Updated User');
    component.save();

    expect(component.success()).toBe('');
    expect(component.error()).not.toBe('');
    expect(component.profile()).toEqual(profile);
  });

  it('rejects a successful response without a profile', () => {
    api.updateMyProfile.mockReturnValue(of({
      ...response,
      profile: null,
    }));

    createComponent();

    component.form.controls.fullName.setValue('Updated User');
    component.save();

    expect(component.success()).toBe('');
    expect(component.error()).not.toBe('');
  });

  it('rejects a returned profile belonging to another user', () => {
    api.updateMyProfile.mockReturnValue(of({
      ...response,
      profile: {
        ...updated,
        userId: 'different-user',
      },
    }));

    createComponent();

    component.form.controls.fullName.setValue('Updated User');
    component.save();

    expect(component.profile()).toEqual(profile);
    expect(component.success()).toBe('');
    expect(component.error()).not.toBe('');
  });

  it('handles unauthorized profile loading', () => {
    api.getMyProfile.mockReturnValue(
      throwError(() => failure(401)),
    );

    createComponent();

    expect(component.profile()).toBeNull();
    expect(component.error()).toContain('session has expired');
    expect(component.loading()).toBe(false);
  });

  it('handles forbidden profile access', () => {
    api.getMyProfile.mockReturnValue(
      throwError(() => failure(403)),
    );

    createComponent();

    expect(component.profile()).toBeNull();
    expect(component.error()).toContain('permission');
  });

  it('allows retrying a failed profile load', () => {
    api.getMyProfile
      .mockReturnValueOnce(throwError(() => failure(0)))
      .mockReturnValueOnce(of(profile));

    createComponent();

    expect(component.error()).toContain('Unable to connect');

    component.loadProfile();

    expect(component.profile()).toEqual(profile);
    expect(component.error()).toBe('');
    expect(api.getMyProfile).toHaveBeenCalledTimes(2);
  });

  it('handles backend validation failure during save', () => {
    api.updateMyProfile.mockReturnValue(
      throwError(() => failure(400)),
    );

    createComponent();

    component.form.controls.fullName.setValue('Updated User');
    component.save();

    expect(component.error()).toContain(
      'Check your profile information',
    );

    expect(component.success()).toBe('');
    expect(component.saving()).toBe(false);
    expect(component.hasChanges()).toBe(true);
  });

  it('handles network failure without losing edited values', () => {
    api.updateMyProfile.mockReturnValue(
      throwError(() => failure(0)),
    );

    createComponent();

    component.form.controls.fullName.setValue('Updated User');
    component.save();

    expect(component.error()).toContain('Unable to connect');
    expect(component.form.controls.fullName.value)
      .toBe('Updated User');

    expect(component.saving()).toBe(false);
  });

  it('prevents duplicate profile update submissions', () => {
    const pending = new Subject<UpdateMyProfileResponse>();

    api.updateMyProfile.mockReturnValue(pending);

    createComponent();

    component.form.controls.fullName.setValue('Updated User');

    component.save();
    component.save();

    expect(component.saving()).toBe(true);
    expect(api.updateMyProfile).toHaveBeenCalledTimes(1);

    pending.next(response);
    pending.complete();

    expect(component.saving()).toBe(false);
    expect(component.profile()).toEqual(updated);
  });

  it('formats the HR Manager role correctly', () => {
    createComponent();

    expect(component.roleLabel('HRManager')).toBe('HR Manager');
    expect(component.roleLabel('CEO')).toBe('CEO');
    expect(component.roleLabel('Employee')).toBe('Employee');
    expect(component.roleLabel('Candidate')).toBe('Candidate');
  });
});
