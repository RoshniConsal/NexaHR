import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AuthService } from '../../../../core/auth/auth.service';
import type { UserProfile } from '../../../../core/auth/auth.models';

import { CompanySettings } from './company-settings';
import { CompanyApiService } from '../../services/company-api.service';

import type {
  CompanySettingsResponse,
  CompanySettingsOperationResponse,
} from '../../models/company.models';

describe('CompanySettings', () => {
  const hr: UserProfile = {
    userId: '11111111-1111-4111-8111-111111111111',
    fullName: 'Test HR Manager',
    email: 'hr@example.test',
    phoneNumber: null,
    role: 'HRManager',
    emailConfirmed: true,
    isActive: true,
  };

  const settings: CompanySettingsResponse = {
    companyName: 'Example Company',
    supportEmail: 'support@example.test',
    supportPhone: '+94112345678',
    businessTimeZone: 'Asia/Colombo',
    isConfigured: true,
    updatedAtUtc: '2026-12-02T08:00:00Z',
    rowVersion: 'AAAAAAAAAAE=',
  };

  const updated: CompanySettingsResponse = {
    ...settings,
    companyName: 'Updated Company',
    rowVersion: 'AAAAAAAAAAI=',
  };

  const profile = signal<UserProfile | null>(hr);

  const api = {
    getSettings: vi.fn(),
    updateSettings: vi.fn(),
  };

  function result(
    value: CompanySettingsResponse,
  ): CompanySettingsOperationResponse {
    return {
      success: true,
      code: 'success',
      message: 'Completed.',
      settings: value,
    };
  }

  beforeEach(async () => {
    vi.resetAllMocks();

    profile.set(hr);

    api.getSettings.mockReturnValue(of(settings));
    api.updateSettings.mockReturnValue(of(result(updated)));

    await TestBed.configureTestingModule({
      imports: [CompanySettings],
      providers: [
        {
          provide: CompanyApiService,
          useValue: api,
        },
        {
          provide: AuthService,
          useValue: { profile },
        },
      ],
    }).compileComponents();
  });

  function create(): CompanySettings {
    const fixture = TestBed.createComponent(CompanySettings);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  function prepareEdit(
    component: CompanySettings,
  ): void {
    component.beginEdit();

    component.form.controls.companyName
      .setValue('Updated Company');
  }

  it('creates the company settings component', () => {
    expect(create()).toBeTruthy();
  });

  it('loads configured HR settings', () => {
    const component = create();

    expect(api.getSettings).toHaveBeenCalledTimes(1);
    expect(component.settings()).toEqual(settings);
    expect(component.loading()).toBe(false);
    expect(component.refreshRequired()).toBe(false);
    expect(component.error()).toBe('');
  });

  it('renders the company name', () => {
    const fixture = TestBed.createComponent(CompanySettings);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent)
      .toContain('Example Company');
  });

  it('allows an active verified HR Manager to edit', () => {
    const component = create();

    expect(component.canEdit()).toBe(true);

    component.beginEdit();

    expect(component.editing()).toBe(true);
  });

  it.each([
    'CEO',
    'Employee',
    'Candidate',
  ] as const)(
    'loads valid read-only settings for %s without RowVersion',
    role => {
      profile.set({ ...hr, role });

      const readOnly = {
        ...settings,
        rowVersion: null,
        updatedAtUtc: null,
      };

      api.getSettings.mockReturnValue(of(readOnly));

      const component = create();

      expect(component.settings()).toEqual(readOnly);
      expect(component.error()).toBe('');
      expect(component.refreshRequired()).toBe(false);
      expect(component.canEdit()).toBe(false);

      component.beginEdit();
      component.submit();

      expect(component.editing()).toBe(false);
      expect(api.updateSettings).not.toHaveBeenCalled();
    },
  );

  it('rejects unexpected concurrency metadata for CEO', () => {
    profile.set({ ...hr, role: 'CEO' });

    const component = create();

    expect(component.settings()).toBeNull();
    expect(component.refreshRequired()).toBe(true);
  });

  it('blocks inactive HR Manager edits', () => {
    profile.set({ ...hr, isActive: false });

    expect(create().canEdit()).toBe(false);
  });

  it('blocks unverified HR Manager edits', () => {
    profile.set({ ...hr, emailConfirmed: false });

    expect(create().canEdit()).toBe(false);
  });

  it('blocks edits without an authenticated profile', () => {
    profile.set(null);

    expect(create().canEdit()).toBe(false);
  });

  it.each([
    null,
    '',
    'invalid',
    'AAAA',
    'AAAAAAAAAAA',
    'AAAAAAAAAAB=',
  ])('rejects invalid HR RowVersion %s', rowVersion => {
    api.getSettings.mockReturnValue(of({
      ...settings,
      rowVersion,
    }));

    const component = create();

    expect(component.settings()).toBeNull();
    expect(component.refreshRequired()).toBe(true);
    expect(component.error()).toContain('Invalid');
  });

  it('rejects invalid update dates', () => {
    api.getSettings.mockReturnValue(of({
      ...settings,
      updatedAtUtc: 'invalid-date',
    }));

    expect(create().settings()).toBeNull();
  });

  it('rejects unexpected business timezone', () => {
    api.getSettings.mockReturnValue(of({
      ...settings,
      businessTimeZone: 'UTC',
    }));

    expect(create().settings()).toBeNull();
  });

  it('rejects a malformed settings response', () => {
    api.getSettings.mockReturnValue(of(null));

    const component = create();

    expect(component.settings()).toBeNull();
    expect(component.refreshRequired()).toBe(true);
  });

  it('loads an unconfigured company', () => {
    api.getSettings.mockReturnValue(of({
      companyName: null,
      supportEmail: null,
      supportPhone: null,
      businessTimeZone: 'Asia/Colombo',
      isConfigured: false,
      updatedAtUtc: null,
      rowVersion: null,
    }));

    const component = create();

    expect(component.settings()?.isConfigured).toBe(false);
    expect(component.error()).toBe('');
    expect(component.form.controls.companyName.value).toBe('');
  });

  it('creates initial settings with a null RowVersion', () => {
    api.getSettings.mockReturnValue(of({
      companyName: null,
      supportEmail: null,
      supportPhone: null,
      businessTimeZone: 'Asia/Colombo',
      isConfigured: false,
      updatedAtUtc: null,
      rowVersion: null,
    }));

    api.updateSettings.mockReturnValue(of(result({
      ...updated,
      supportEmail: null,
      supportPhone: null,
    })));

    const component = create();

    prepareEdit(component);
    component.submit();

    expect(api.updateSettings).toHaveBeenCalledWith({
      companyName: 'Updated Company',
      supportEmail: null,
      supportPhone: null,
      rowVersion: null,
    });

    expect(component.success()).toContain('saved successfully');
  });

  it('updates settings with the exact current RowVersion', () => {
    const component = create();

    prepareEdit(component);

    component.form.controls.companyName
      .setValue(' Updated Company ');

    component.submit();

    expect(api.updateSettings).toHaveBeenCalledWith({
      companyName: 'Updated Company',
      supportEmail: settings.supportEmail,
      supportPhone: settings.supportPhone,
      rowVersion: settings.rowVersion,
    });

    expect(component.settings()).toEqual(updated);
    expect(component.success()).toContain('saved successfully');
    expect(component.editing()).toBe(false);
    expect(component.saving()).toBe(false);
  });

  it('clears optional support fields explicitly', () => {
    api.updateSettings.mockReturnValue(of(result({
      ...updated,
      supportEmail: null,
      supportPhone: null,
    })));

    const component = create();

    prepareEdit(component);

    component.form.controls.supportEmail.setValue('');
    component.form.controls.supportPhone.setValue('');

    component.submit();

    expect(api.updateSettings).toHaveBeenCalledWith({
      companyName: 'Updated Company',
      supportEmail: null,
      supportPhone: null,
      rowVersion: settings.rowVersion,
    });
  });

  it('rejects an unchanged form', () => {
    const component = create();

    component.beginEdit();
    component.submit();

    expect(api.updateSettings).not.toHaveBeenCalled();
    expect(component.error()).toContain('No changes');
  });

  it.each([
    '',
    'A',
    '   ',
    'x'.repeat(201),
  ])('rejects invalid company name %s', name => {
    const component = create();

    prepareEdit(component);

    component.form.controls.companyName.setValue(name);

    component.submit();

    expect(api.updateSettings).not.toHaveBeenCalled();
  });

  it('rejects an invalid support email', () => {
    const component = create();

    prepareEdit(component);

    component.form.controls.supportEmail
      .setValue('invalid-email');

    component.submit();

    expect(api.updateSettings).not.toHaveBeenCalled();
  });

  it('rejects an oversized support phone', () => {
    const component = create();

    prepareEdit(component);

    component.form.controls.supportPhone
      .setValue('1'.repeat(31));

    component.submit();

    expect(api.updateSettings).not.toHaveBeenCalled();
  });

  it('cancels changes and restores saved values', () => {
    const component = create();

    prepareEdit(component);
    component.cancel();

    expect(component.editing()).toBe(false);

    expect(component.form.controls.companyName.value)
      .toBe(settings.companyName);

    expect(api.updateSettings).not.toHaveBeenCalled();
  });

  it('prevents duplicate submissions while saving', () => {
    const pending =
      new Subject<CompanySettingsOperationResponse>();

    api.updateSettings.mockReturnValue(pending);

    const component = create();

    prepareEdit(component);

    component.submit();
    component.submit();

    expect(component.saving()).toBe(true);
    expect(api.updateSettings).toHaveBeenCalledTimes(1);

    pending.next(result(updated));
    pending.complete();

    expect(component.saving()).toBe(false);
  });

  it('rechecks permission before submitting', () => {
    const component = create();

    prepareEdit(component);

    profile.set({ ...hr, role: 'Employee' });

    component.submit();

    expect(api.updateSettings).not.toHaveBeenCalled();
  });

  it('rejects an update response after session identity changes', () => {
    const pending =
      new Subject<CompanySettingsOperationResponse>();

    api.updateSettings.mockReturnValue(pending);

    const component = create();

    prepareEdit(component);
    component.submit();

    profile.set({
      ...hr,
      userId: 'different-user',
    });

    pending.next(result(updated));
    pending.complete();

    expect(component.refreshRequired()).toBe(true);
    expect(component.success()).toBe('');
    expect(component.error()).toContain('session has changed');
  });

  it('rejects a null update response safely', () => {
    api.updateSettings.mockReturnValue(of(null));

    const component = create();

    prepareEdit(component);
    component.submit();

    expect(component.refreshRequired()).toBe(true);
    expect(component.success()).toBe('');
  });

  it('rejects a failed operation response', () => {
    api.updateSettings.mockReturnValue(of({
      success: false,
      code: 'validation_error',
      message: 'Failed.',
      settings: null,
    }));

    const component = create();

    prepareEdit(component);
    component.submit();

    expect(component.refreshRequired()).toBe(true);
    expect(component.success()).toBe('');
  });

  it('rejects an update response with mismatched values', () => {
    api.updateSettings.mockReturnValue(of(result({
      ...updated,
      companyName: 'Unexpected Company',
    })));

    const component = create();

    prepareEdit(component);
    component.submit();

    expect(component.refreshRequired()).toBe(true);
    expect(component.success()).toBe('');
  });

  it('rejects an invalid updated RowVersion', () => {
    api.updateSettings.mockReturnValue(of(result({
      ...updated,
      rowVersion: 'invalid',
    })));

    const component = create();

    prepareEdit(component);
    component.submit();

    expect(component.refreshRequired()).toBe(true);
    expect(component.success()).toBe('');
  });

  it.each([0, 401, 403, 409, 500])(
    'requires reload after uncertain or denied update %s',
    status => {
      api.updateSettings.mockReturnValue(throwError(
        () => new HttpErrorResponse({ status }),
      ));

      const component = create();

      prepareEdit(component);
      component.submit();

      expect(component.refreshRequired()).toBe(true);
      expect(component.editing()).toBe(false);
      expect(component.success()).toBe('');
      expect(component.saving()).toBe(false);
    },
  );

  it('allows correction after a validation failure', () => {
    api.updateSettings.mockReturnValue(throwError(
      () => new HttpErrorResponse({ status: 400 }),
    ));

    const component = create();

    prepareEdit(component);
    component.submit();

    expect(component.editing()).toBe(true);
    expect(component.refreshRequired()).toBe(false);
    expect(component.error()).toContain('invalid');
  });

  it('reloads settings after a failed request', () => {
    api.getSettings.mockReturnValue(throwError(
      () => new HttpErrorResponse({ status: 0 }),
    ));

    const component = create();

    expect(component.refreshRequired()).toBe(true);

    api.getSettings.mockReturnValue(of(settings));

    component.load();

    expect(component.settings()).toEqual(settings);
    expect(component.refreshRequired()).toBe(false);
    expect(component.error()).toBe('');
  });
});
