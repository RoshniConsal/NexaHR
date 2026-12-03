import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';

import {
  of,
  Subject,
  throwError,
} from 'rxjs';

import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AcceptInvitation } from './accept-invitation';

import {
  AuthService,
} from '../../../../core/auth/auth.service';

import type {
  UserProfile,
} from '../../../../core/auth/auth.models';

import {
  InvitationsApiService,
} from '../../../administration/services/invitations-api.service';

import type {
  InvitationPreviewResponse,
  InvitationAcceptanceResponse,
} from '../../../administration/models/invitations.models';

describe('AcceptInvitation', () => {
  const token = 'synthetic-invitation-token';

  const identity: UserProfile = {
    userId: 'synthetic-user-id',
    fullName: 'Example User',
    email: 'user@example.test',
    phoneNumber: null,
    role: 'Employee',
    emailConfirmed: true,
    isActive: true,
  };

  const validForm = {
    fullName: '  Example User  ',
    password: 'Example!456',
    confirmPassword: 'Example!456',
  };

  function validPreview(): InvitationPreviewResponse {
    return {
      isValid: true,
      message: 'Valid invitation.',
      maskedEmail: 'u***@example.test',
      role: 'Employee',
      expiresAtUtc: new Date(
        Date.now() + 86400000,
      ).toISOString(),
    };
  }

  function accepted(): InvitationAcceptanceResponse {
    return {
      success: true,
      code: 'success',
      message: 'Invitation accepted.',
      userId: identity.userId,
      invitationId: 'synthetic-invitation-id',
      role: 'Employee',
      acceptedAtUtc: new Date().toISOString(),
    };
  }

  async function setup(
    params: Record<string, string | string[]> = { token },
    initialProfile: UserProfile | null = null,
    navigation: Promise<boolean> = Promise.resolve(true),
  ) {
    const profile = signal<UserProfile | null>(
      initialProfile,
    );

    const preview = vi.fn().mockImplementation(
      () => of(validPreview()),
    );

    const accept = vi.fn().mockImplementation(
      () => of(accepted()),
    );

    const login = vi.fn().mockImplementation(() => {
      profile.set({ ...identity });
      return of({ ...identity });
    });

    const logout = vi.fn().mockImplementation(() => {
      profile.set(null);
      return of(undefined);
    });

    await TestBed.configureTestingModule({
      imports: [AcceptInvitation],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap(params),
            },
          },
        },
        {
          provide: InvitationsApiService,
          useValue: { preview, accept },
        },
        {
          provide: AuthService,
          useValue: { profile, login, logout },
        },
      ],
    }).compileComponents();

    const navigate = vi.spyOn(
      TestBed.inject(Router),
      'navigate',
    ).mockReturnValue(navigation);

    const fixture = TestBed.createComponent(
      AcceptInvitation,
    );

    fixture.detectChanges();

    await Promise.resolve();

    return {
      fixture,
      component: fixture.componentInstance,
      profile,
      preview,
      accept,
      login,
      logout,
      navigate,
    };
  }

  async function ready(
    profile: UserProfile | null = null,
  ) {
    const context = await setup({ token }, profile);

    context.component.loadPreview();

    expect(context.component.preview()?.isValid)
      .toBe(true);

    return context;
  }

  it('creates the invitation component', async () => {
    const { component } = await setup();

    expect(component).toBeTruthy();
    expect(component.validLink()).toBe(true);
  });

  it('rejects missing tokens', async () => {
    const { component, preview } = await setup({});

    component.loadPreview();

    expect(component.validLink()).toBe(false);
    expect(preview).not.toHaveBeenCalled();
  });

  it('rejects duplicate tokens', async () => {
    const { component, preview } = await setup({
      token: [token, token],
    });

    component.loadPreview();

    expect(component.validLink()).toBe(false);
    expect(preview).not.toHaveBeenCalled();
  });

  it('rejects oversized tokens', async () => {
    const { component } = await setup({
      token: 'x'.repeat(257),
    });

    expect(component.validLink()).toBe(false);
  });

  it('rejects tokens containing whitespace', async () => {
    const { component } = await setup({
      token: 'invalid token',
    });

    expect(component.validLink()).toBe(false);
  });

  it('requests removal of the token from the URL', async () => {
    const { navigate } = await setup();

    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: { token: null },
        replaceUrl: true,
      }),
    );
  });

  it('blocks preview while URL removal is pending', async () => {
    let resolve!: (value: boolean) => void;

    const pending = new Promise<boolean>(done => {
      resolve = done;
    });

    const { component, preview } = await setup(
      { token },
      null,
      pending,
    );

    component.loadPreview();

    expect(preview).not.toHaveBeenCalled();

    resolve(true);
    await pending;
    await Promise.resolve();

    component.loadPreview();

    expect(preview).toHaveBeenCalledTimes(1);
  });

  it('fails closed when URL removal fails', async () => {
    const { component, preview } = await setup(
      { token },
      null,
      Promise.resolve(false),
    );

    component.loadPreview();

    expect(component.validLink()).toBe(false);
    expect(preview).not.toHaveBeenCalled();
  });

  it('does not display the invitation token', async () => {
    const { fixture } = await setup();

    expect(fixture.nativeElement.textContent)
      .not.toContain(token);
  });

  it('does not automatically preview or accept', async () => {
    const { preview, accept } = await setup();

    expect(preview).not.toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();
  });

  it('submits the exact preview DTO', async () => {
    const { preview, component } = await ready();

    expect(preview).toHaveBeenCalledWith({ token });
    expect(component.preview()?.maskedEmail)
      .toBe('u***@example.test');
  });

  it('rejects an invalid preview response', async () => {
    const { component, preview } = await setup();

    preview.mockReturnValue(of({
      ...validPreview(),
      isValid: false,
    }));

    component.loadPreview();

    expect(component.validLink()).toBe(false);
    expect(component.preview()).toBeNull();
  });

  it('rejects an expired invitation', async () => {
    const { component, preview } = await setup();

    preview.mockReturnValue(of({
      ...validPreview(),
      expiresAtUtc: new Date(
        Date.now() - 1000,
      ).toISOString(),
    }));

    component.loadPreview();

    expect(component.validLink()).toBe(false);
  });

  it('rejects an unknown invitation role', async () => {
    const { component, preview } = await setup();

    preview.mockReturnValue(of({
      ...validPreview(),
      role: 'UnknownRole',
    }));

    component.loadPreview();

    expect(component.validLink()).toBe(false);
  });

  it('handles invalid or revoked invitation responses', async () => {
    const { component, preview } = await setup();

    preview.mockReturnValue(throwError(
      () => new HttpErrorResponse({ status: 400 }),
    ));

    component.loadPreview();

    expect(component.validLink()).toBe(false);
    expect(component.loading()).toBe(false);
  });

  it('allows preview retry after network failure', async () => {
    const { component, preview } = await setup();

    preview.mockReturnValue(throwError(
      () => new HttpErrorResponse({ status: 0 }),
    ));

    component.loadPreview();

    expect(component.validLink()).toBe(true);
    expect(component.error()).toContain('connect');

    preview.mockReturnValue(of(validPreview()));

    component.loadPreview();

    expect(component.preview()?.isValid).toBe(true);
  });

  it('prevents duplicate preview requests', async () => {
    const { component, preview } = await setup();

    const pending =
      new Subject<InvitationPreviewResponse>();

    preview.mockReturnValue(pending);

    component.loadPreview();
    component.loadPreview();

    expect(preview).toHaveBeenCalledTimes(1);

    pending.next(validPreview());
    pending.complete();

    expect(component.loading()).toBe(false);
  });

  it('rejects an empty account form', async () => {
    const { component, accept } = await ready();

    component.submitNewAccount();

    expect(component.form.invalid).toBe(true);
    expect(accept).not.toHaveBeenCalled();
  });

  it('rejects invalid full names', async () => {
    const { component, accept } = await ready();

    component.form.setValue({
      ...validForm,
      fullName: ' ',
    });

    component.submitNewAccount();

    expect(accept).not.toHaveBeenCalled();
  });

  it('rejects weak passwords', async () => {
    const { component, accept } = await ready();

    component.form.setValue({
      ...validForm,
      password: 'weak',
      confirmPassword: 'weak',
    });

    component.submitNewAccount();

    expect(accept).not.toHaveBeenCalled();
  });

  it('rejects mismatched passwords', async () => {
    const { component, accept } = await ready();

    component.form.setValue({
      ...validForm,
      confirmPassword: 'Different!456',
    });

    component.submitNewAccount();

    expect(accept).not.toHaveBeenCalled();
  });

  it('submits the exact new account DTO', async () => {
    const { component, accept } = await ready();

    component.form.setValue(validForm);
    component.submitNewAccount();

    expect(accept).toHaveBeenCalledWith({
      token,
      fullName: 'Example User',
      password: validForm.password,
      confirmPassword: validForm.confirmPassword,
    });

    expect(component.completed()).toBe(true);
  });

  it('clears passwords after acceptance', async () => {
    const { component } = await ready();

    component.form.setValue(validForm);
    component.showPassword.set(true);
    component.showConfirmation.set(true);

    component.submitNewAccount();

    expect(component.form.controls.password.value)
      .toBe('');

    expect(component.form.controls.confirmPassword.value)
      .toBe('');

    expect(component.showPassword()).toBe(false);
    expect(component.showConfirmation()).toBe(false);
    expect(component.validLink()).toBe(false);
  });

  it('prevents duplicate account creation', async () => {
    const { component, accept } = await ready();

    const pending =
      new Subject<InvitationAcceptanceResponse>();

    accept.mockReturnValue(pending);

    component.form.setValue(validForm);
    component.submitNewAccount();
    component.submitNewAccount();

    expect(accept).toHaveBeenCalledTimes(1);

    pending.next(accepted());
    pending.complete();

    component.submitNewAccount();

    expect(accept).toHaveBeenCalledTimes(1);
  });

  it('does not report success for a failed response', async () => {
    const { component, accept } = await ready();

    accept.mockReturnValue(of({
      ...accepted(),
      success: false,
    }));

    component.form.setValue(validForm);
    component.submitNewAccount();

    expect(component.completed()).toBe(false);
  });

  it('rejects acceptance with a mismatched role', async () => {
    const { component, accept } = await ready();

    accept.mockReturnValue(of({
      ...accepted(),
      role: 'CEO',
    }));

    component.form.setValue(validForm);
    component.submitNewAccount();

    expect(component.completed()).toBe(false);
  });

  it('handles sign-in-required without losing the invitation', async () => {
    const { component, accept } = await ready();

    accept.mockReturnValue(throwError(
      () => new HttpErrorResponse({
        status: 401,
        error: { code: 'sign_in_required' },
      }),
    ));

    component.form.setValue(validForm);
    component.submitNewAccount();

    expect(component.signInRequired()).toBe(true);
    expect(component.existingAccount()).toBe(true);
    expect(component.validLink()).toBe(true);
    expect(component.completed()).toBe(false);

    expect(component.form.controls.password.value)
      .toBe('');
  });

  it('handles acceptance rate limiting', async () => {
    const { component, accept } = await ready();

    accept.mockReturnValue(throwError(
      () => new HttpErrorResponse({ status: 429 }),
    ));

    component.form.setValue(validForm);
    component.submitNewAccount();

    expect(component.error()).toContain('Too many');
    expect(component.completed()).toBe(false);
    expect(component.validLink()).toBe(true);
  });

  it('does not create accounts while signed in', async () => {
    const { component, accept } = await ready(identity);

    component.form.setValue(validForm);
    component.submitNewAccount();

    expect(accept).not.toHaveBeenCalled();
  });

  it('signs in without automatically accepting', async () => {
    const { component, login, accept } = await ready();

    component.chooseExistingAccount();

    component.signInForm.setValue({
      email: identity.email,
      password: 'Example!456',
    });

    component.submitSignIn();

    expect(login).toHaveBeenCalledWith(
      identity.email,
      'Example!456',
    );

    expect(accept).not.toHaveBeenCalled();

    expect(component.signInForm.controls.password.value)
      .toBe('');
  });

  it('rejects an empty existing account form', async () => {
    const { component, login } = await ready();

    component.chooseExistingAccount();
    component.submitSignIn();

    expect(login).not.toHaveBeenCalled();
  });

  it('handles failed existing account sign-in', async () => {
    const { component, login, accept } = await ready();

    login.mockReturnValue(throwError(
      () => new HttpErrorResponse({ status: 401 }),
    ));

    component.chooseExistingAccount();

    component.signInForm.setValue({
      email: identity.email,
      password: 'Example!456',
    });

    component.submitSignIn();

    expect(component.error()).toContain('Unable to sign in');
    expect(accept).not.toHaveBeenCalled();
    expect(component.signingIn()).toBe(false);
  });

  it('accepts using the authenticated account without passwords', async () => {
    const { component, accept } = await ready(identity);

    component.submitExistingAccount();

    expect(accept).toHaveBeenCalledWith({ token });
    expect(component.completed()).toBe(true);
    expect(component.acceptedWithSession()).toBe(true);
  });

  it('blocks authenticated acceptance for a wrong role', async () => {
    const { component, accept } = await ready({
      ...identity,
      role: 'Candidate',
    });

    component.submitExistingAccount();

    expect(accept).not.toHaveBeenCalled();
  });

  it('blocks inactive accounts', async () => {
    const { component, accept } = await ready({
      ...identity,
      isActive: false,
    });

    component.submitExistingAccount();

    expect(accept).not.toHaveBeenCalled();
  });

  it('blocks unverified accounts', async () => {
    const { component, accept } = await ready({
      ...identity,
      emailConfirmed: false,
    });

    component.submitExistingAccount();

    expect(accept).not.toHaveBeenCalled();
  });

  it('rejects acceptance for a different user ID', async () => {
    const { component, accept } = await ready(identity);

    accept.mockReturnValue(of({
      ...accepted(),
      userId: 'different-user-id',
    }));

    component.submitExistingAccount();

    expect(component.completed()).toBe(false);
  });

  it('rejects a response after the account changes', async () => {
    const { component, accept, profile } =
      await ready(identity);

    const pending =
      new Subject<InvitationAcceptanceResponse>();

    accept.mockReturnValue(pending);

    component.submitExistingAccount();

    profile.set({
      ...identity,
      userId: 'different-user-id',
    });

    pending.next(accepted());
    pending.complete();

    expect(component.completed()).toBe(false);
  });

  it('preserves the invitation after identity mismatch', async () => {
    const { component, accept } = await ready(identity);

    accept.mockReturnValue(throwError(
      () => new HttpErrorResponse({
        status: 403,
        error: { code: 'identity_mismatch' },
      }),
    ));

    component.submitExistingAccount();

    expect(component.validLink()).toBe(true);
    expect(component.completed()).toBe(false);
    expect(component.error()).toContain('different account');
  });

  it('supports switching to the invited account', async () => {
    const { component, logout, profile } =
      await ready(identity);

    component.signOutForInvitation();

    expect(logout).toHaveBeenCalledTimes(1);
    expect(profile()).toBeNull();
    expect(component.existingAccount()).toBe(true);
    expect(component.validLink()).toBe(true);
  });

  it('rechecks invitation expiry before acceptance', async () => {
    const { component, accept } = await ready(identity);

    component.preview.set({
      ...validPreview(),
      expiresAtUtc: new Date(
        Date.now() - 1000,
      ).toISOString(),
    });

    component.submitExistingAccount();

    expect(accept).not.toHaveBeenCalled();
    expect(component.validLink()).toBe(false);
  });

  it('prevents duplicate authenticated acceptance', async () => {
    const { component, accept } = await ready(identity);

    const pending =
      new Subject<InvitationAcceptanceResponse>();

    accept.mockReturnValue(pending);

    component.submitExistingAccount();
    component.submitExistingAccount();

    expect(accept).toHaveBeenCalledTimes(1);

    pending.next(accepted());
    pending.complete();

    expect(component.completed()).toBe(true);
  });
});
