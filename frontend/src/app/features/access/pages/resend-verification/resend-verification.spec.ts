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

import { ResendVerification } from './resend-verification';
import { AccessApiService } from '../../services/access-api.service';
import { AuthOperationResponse } from '../../models/access.models';

describe('ResendVerification', () => {
  let component: ResendVerification;

  const resendVerification = vi.fn();
  const email = 'candidate@example.test';

  beforeEach(async () => {
    resendVerification.mockReset();

    await TestBed.configureTestingModule({
      imports: [ResendVerification],
      providers: [
        provideRouter([]),
        {
          provide: AccessApiService,
          useValue: { resendVerification },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(ResendVerification);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('creates the resend verification component', () => {
    expect(component).toBeTruthy();
  });

  it('rejects an empty email', () => {
    component.submit();

    expect(resendVerification).not.toHaveBeenCalled();
  });

  it('rejects an invalid email', () => {
    component.form.setValue({ email: 'invalid' });
    component.submit();

    expect(resendVerification).not.toHaveBeenCalled();
  });

  it('submits the exact email request', () => {
    resendVerification.mockReturnValue(
      of({
        success: true,
        message: 'If eligible, email will be sent.',
      }),
    );

    component.form.setValue({ email });
    component.submit();

    expect(resendVerification).toHaveBeenCalledWith({ email });
    expect(component.completed()).toBe(true);
    expect(component.form.controls.email.value).toBe('');
  });

  it('does not show success for an unsuccessful response', () => {
    resendVerification.mockReturnValue(
      of({ success: false, message: 'Failed.' }),
    );

    component.form.setValue({ email });
    component.submit();

    expect(component.completed()).toBe(false);
    expect(component.error()).not.toBe('');
  });

  it('handles rate limiting', () => {
    resendVerification.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 429 })),
    );

    component.form.setValue({ email });
    component.submit();

    expect(component.error()).toContain('Too many requests');
    expect(component.completed()).toBe(false);
  });

  it('handles network failure', () => {
    resendVerification.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );

    component.form.setValue({ email });
    component.submit();

    expect(component.error()).toContain('Unable to connect');
    expect(component.busy()).toBe(false);
  });

  it('prevents duplicate submissions', () => {
    const response = new Subject<AuthOperationResponse>();

    resendVerification.mockReturnValue(
      response.asObservable(),
    );

    component.form.setValue({ email });

    component.submit();
    component.submit();

    expect(resendVerification).toHaveBeenCalledTimes(1);

    response.next({
      success: true,
      message: 'Request accepted.',
    });

    response.complete();

    expect(component.completed()).toBe(true);
    expect(component.busy()).toBe(false);
  });
});
