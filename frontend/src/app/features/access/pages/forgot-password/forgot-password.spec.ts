import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { ForgotPassword } from './forgot-password';
import { AccessApiService } from '../../services/access-api.service';
import { AuthOperationResponse } from '../../models/access.models';

describe('ForgotPassword', () => {
  let component: ForgotPassword;

  const forgotPassword = vi.fn();
  const email = 'candidate@example.test';

  beforeEach(async () => {
    forgotPassword.mockReset();

    await TestBed.configureTestingModule({
      imports: [ForgotPassword],
      providers: [
        provideRouter([]),
        {
          provide: AccessApiService,
          useValue: { forgotPassword },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ForgotPassword);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('creates the forgot password component', () => {
    expect(component).toBeTruthy();
  });

  it('rejects an empty email', () => {
    component.submit();

    expect(forgotPassword).not.toHaveBeenCalled();
  });

  it('rejects an invalid email', () => {
    component.form.setValue({ email: 'invalid' });
    component.submit();

    expect(forgotPassword).not.toHaveBeenCalled();
  });

  it('submits the exact email request', () => {
    forgotPassword.mockReturnValue(
      of({
        success: true,
        message: 'If eligible, a recovery email will be sent.',
      }),
    );

    component.form.setValue({ email });
    component.submit();

    expect(forgotPassword).toHaveBeenCalledWith({ email });
    expect(component.completed()).toBe(true);
    expect(component.form.controls.email.value).toBe('');
  });

  it('does not show success for an unsuccessful response', () => {
    forgotPassword.mockReturnValue(
      of({ success: false, message: 'Failed.' }),
    );

    component.form.setValue({ email });
    component.submit();

    expect(component.completed()).toBe(false);
    expect(component.error()).not.toBe('');
  });

  it('handles rate limiting', () => {
    forgotPassword.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 429 })),
    );

    component.form.setValue({ email });
    component.submit();

    expect(component.error()).toContain('Too many requests');
    expect(component.completed()).toBe(false);
  });

  it('handles network failure', () => {
    forgotPassword.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );

    component.form.setValue({ email });
    component.submit();

    expect(component.error()).toContain('Unable to connect');
    expect(component.busy()).toBe(false);
  });

  it('prevents duplicate submissions', () => {
    const response = new Subject<AuthOperationResponse>();

    forgotPassword.mockReturnValue(
      response.asObservable(),
    );

    component.form.setValue({ email });

    component.submit();
    component.submit();

    expect(forgotPassword).toHaveBeenCalledTimes(1);

    response.next({
      success: true,
      message: 'Request accepted.',
    });

    response.complete();

    expect(component.completed()).toBe(true);
    expect(component.busy()).toBe(false);
  });
});
