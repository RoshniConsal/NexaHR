import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ResetPassword } from './reset-password';
import { AccessApiService } from '../../services/access-api.service';
import { AuthOperationResponse } from '../../models/access.models';

describe('ResetPassword', () => {
  const email = 'candidate@example.test';
  const token = 'unit-test-reset-token';

  const validForm = {
    newPassword: 'Example!456',
    confirmPassword: 'Example!456',
  };

  async function setup(
    params: Record<string, string> = { email, token },
  ) {
    const resetPassword = vi.fn();

    await TestBed.configureTestingModule({
      imports: [ResetPassword],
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
          provide: AccessApiService,
          useValue: { resetPassword },
        },
      ],
    }).compileComponents();

    const navigate = vi.spyOn(
      TestBed.inject(Router),
      'navigate',
    ).mockResolvedValue(true);

    const fixture = TestBed.createComponent(ResetPassword);
    fixture.detectChanges();

    return {
      component: fixture.componentInstance,
      fixture,
      resetPassword,
      navigate,
    };
  }

  it('creates the password reset component', async () => {
    const { component } = await setup();

    expect(component).toBeTruthy();
    expect(component.validLink()).toBe(true);
  });

  it('rejects a missing reset token', async () => {
    const { component, resetPassword } = await setup({ email });

    component.form.setValue(validForm);
    component.submit();

    expect(component.validLink()).toBe(false);
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('rejects an invalid email', async () => {
    const { component } = await setup({
      email: 'invalid-email',
      token,
    });

    expect(component.validLink()).toBe(false);
  });

  it('rejects an oversized token', async () => {
    const { component } = await setup({
      email,
      token: 'x'.repeat(4097),
    });

    expect(component.validLink()).toBe(false);
  });

  it('requests removal of credentials from the URL', async () => {
    const { navigate } = await setup();

    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({
        queryParams: {
          email: null,
          token: null,
        },
        replaceUrl: true,
      }),
    );
  });

  it('does not display the reset token', async () => {
    const { fixture } = await setup();

    expect(fixture.nativeElement.textContent)
      .not.toContain(token);
  });

  it('does not automatically consume the token', async () => {
    const { resetPassword } = await setup();

    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('rejects an empty password form', async () => {
    const { component, resetPassword } = await setup();

    component.submit();

    expect(component.form.invalid).toBe(true);
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('rejects weak passwords', async () => {
    const { component, resetPassword } = await setup();

    for (const password of [
      'Short!1',
      'lowercase!123',
      'UPPERCASE!123',
      'NoNumber!',
      'NoSymbol123',
      'A1!' + 'a'.repeat(126),
    ]) {
      component.form.setValue({
        newPassword: password,
        confirmPassword: password,
      });

      component.submit();

      expect(component.form.invalid).toBe(true);
    }

    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('rejects mismatched passwords', async () => {
    const { component, resetPassword } = await setup();

    component.form.setValue({
      ...validForm,
      confirmPassword: 'Different!456',
    });

    component.submit();

    expect(component.form.hasError('passwordMismatch'))
      .toBe(true);

    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('submits the exact reset password DTO', async () => {
    const { component, resetPassword } = await setup();

    resetPassword.mockReturnValue(
      of({
        success: true,
        message: 'Password reset successfully.',
      }),
    );

    component.form.setValue(validForm);
    component.submit();

    expect(resetPassword).toHaveBeenCalledWith({
      email,
      token,
      newPassword: validForm.newPassword,
      confirmPassword: validForm.confirmPassword,
    });

    expect(component.completed()).toBe(true);
    expect(component.busy()).toBe(false);
  });

  it('clears passwords after successful reset', async () => {
    const { component, resetPassword } = await setup();

    resetPassword.mockReturnValue(
      of({ success: true, message: 'Password reset.' }),
    );

    component.form.setValue(validForm);
    component.showPassword.set(true);
    component.showConfirmPassword.set(true);

    component.submit();

    expect(component.form.controls.newPassword.value)
      .toBe('');

    expect(component.form.controls.confirmPassword.value)
      .toBe('');

    expect(component.showPassword()).toBe(false);
    expect(component.showConfirmPassword()).toBe(false);
  });

  it('does not show success for a rejected response', async () => {
    const { component, resetPassword } = await setup();

    resetPassword.mockReturnValue(
      of({ success: false, message: 'Reset rejected.' }),
    );

    component.form.setValue(validForm);
    component.submit();

    expect(component.completed()).toBe(false);
    expect(component.error()).not.toBe('');
  });

  it('handles an invalid or expired reset link', async () => {
    const { component, resetPassword } = await setup();

    resetPassword.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );

    component.form.setValue(validForm);
    component.submit();

    expect(component.completed()).toBe(false);
    expect(component.error()).toContain('expired');
    expect(component.busy()).toBe(false);
  });

  it('handles rate limiting', async () => {
    const { component, resetPassword } = await setup();

    resetPassword.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 429 })),
    );

    component.form.setValue(validForm);
    component.submit();

    expect(component.error()).toContain('Too many requests');
    expect(component.completed()).toBe(false);
  });

  it('allows retry after a network failure', async () => {
    const { component, resetPassword } = await setup();

    resetPassword.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );

    component.form.setValue(validForm);
    component.submit();

    expect(component.error()).toContain('Unable to connect');
    expect(component.busy()).toBe(false);
    expect(component.validLink()).toBe(true);
    expect(component.completed()).toBe(false);

    resetPassword.mockReturnValue(
      of({ success: true, message: 'Password reset.' }),
    );

    component.submit();

    expect(component.completed()).toBe(true);
    expect(resetPassword).toHaveBeenCalledTimes(2);
  });

  it('handles server errors without fake success', async () => {
    const { component, resetPassword } = await setup();

    resetPassword.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 500 })),
    );

    component.form.setValue(validForm);
    component.submit();

    expect(component.completed()).toBe(false);
    expect(component.error()).toContain('temporarily unavailable');
    expect(component.busy()).toBe(false);
  });

  it('prevents duplicate submissions', async () => {
    const { component, resetPassword } = await setup();

    const response = new Subject<AuthOperationResponse>();

    resetPassword.mockReturnValue(response.asObservable());

    component.form.setValue(validForm);

    component.submit();
    component.submit();

    expect(resetPassword).toHaveBeenCalledTimes(1);
    expect(component.busy()).toBe(true);

    response.next({
      success: true,
      message: 'Password reset.',
    });

    response.complete();

    expect(component.completed()).toBe(true);
    expect(component.busy()).toBe(false);

    component.submit();

    expect(resetPassword).toHaveBeenCalledTimes(1);
  });
});
