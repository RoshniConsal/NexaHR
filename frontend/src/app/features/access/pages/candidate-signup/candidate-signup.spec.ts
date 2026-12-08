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

import { CandidateSignup } from './candidate-signup';
import { AccessApiService } from '../../services/access-api.service';
import { RegisterResponse } from '../../models/access.models';

describe('CandidateSignup', () => {
  let component: CandidateSignup;

  const register = vi.fn();

  const validForm = {
    fullName: 'Example Candidate',
    email: 'candidate@example.test',
    password: 'Example!123',
    confirmPassword: 'Example!123',
  };

  beforeEach(async () => {
    register.mockReset();

    await TestBed.configureTestingModule({
      imports: [CandidateSignup],
      providers: [
        provideRouter([]),
        {
          provide: AccessApiService,
          useValue: { register },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(CandidateSignup);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('creates the signup component', () => {
    expect(component).toBeTruthy();
  });

  it('does not submit an empty form', () => {
    component.submit();

    expect(component.form.invalid).toBe(true);
    expect(register).not.toHaveBeenCalled();
  });

  it('rejects a weak password', () => {
    component.form.setValue({
      ...validForm,
      password: 'weakpass',
      confirmPassword: 'weakpass',
    });

    component.submit();

    expect(component.form.invalid).toBe(true);
    expect(register).not.toHaveBeenCalled();
  });

  it('rejects mismatched passwords', () => {
    component.form.setValue({
      ...validForm,
      confirmPassword: 'Different!123',
    });

    component.submit();

    expect(component.form.hasError('passwordMismatch')).toBe(true);
    expect(register).not.toHaveBeenCalled();
  });

  it('rejects a whitespace-only name', () => {
    component.form.setValue({
      ...validForm,
      fullName: '   ',
    });

    component.submit();

    expect(register).not.toHaveBeenCalled();
  });

  it('submits the exact DTO and clears passwords on success', () => {
    register.mockReturnValue(
      of({ success: true, message: 'Account created.' }),
    );

    component.form.setValue(validForm);
    component.submit();

    expect(register).toHaveBeenCalledWith(validForm);
    expect(component.completed()).toBe(true);
    expect(component.busy()).toBe(false);
    expect(component.form.controls.password.value).toBe('');
    expect(component.form.controls.confirmPassword.value).toBe('');
  });

  it('does not show success for an unsuccessful response', () => {
    register.mockReturnValue(
      of({ success: false, message: 'Registration failed.' }),
    );

    component.form.setValue(validForm);
    component.submit();

    expect(component.completed()).toBe(false);
    expect(component.error()).not.toBe('');
  });

  it('handles rate limiting without fake success', () => {
    register.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 429 })),
    );

    component.form.setValue(validForm);
    component.submit();

    expect(component.completed()).toBe(false);
    expect(component.error()).toContain('Too many requests');
    expect(component.busy()).toBe(false);
  });

  it('handles network failure', () => {
    register.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );

    component.form.setValue(validForm);
    component.submit();

    expect(component.completed()).toBe(false);
    expect(component.error()).toContain('Unable to connect');
  });

  it('prevents duplicate submission while loading', () => {
    const response = new Subject<RegisterResponse>();

    register.mockReturnValue(response.asObservable());

    component.form.setValue(validForm);

    component.submit();
    component.submit();

    expect(component.busy()).toBe(true);
    expect(register).toHaveBeenCalledTimes(1);

    response.next({ success: true, message: 'Created.' });
    response.complete();

    expect(component.busy()).toBe(false);
    expect(component.completed()).toBe(true);
  });
});
