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

import { VerifyEmail } from './verify-email';
import { AccessApiService } from '../../services/access-api.service';
import { AuthOperationResponse } from '../../models/access.models';

describe('VerifyEmail', () => {
  const email = 'candidate@example.test';
  const token = 'unit-test-verification-token';

  async function setup(
    params: Record<string, string> = { email, token },
  ) {
    const verifyEmail = vi.fn();

    await TestBed.configureTestingModule({
      imports: [VerifyEmail],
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
          useValue: { verifyEmail },
        },
      ],
    }).compileComponents();

    const navigate = vi.spyOn(
      TestBed.inject(Router),
      'navigate',
    ).mockResolvedValue(true);

    const fixture = TestBed.createComponent(VerifyEmail);
    fixture.detectChanges();

    return {
      component: fixture.componentInstance,
      fixture,
      verifyEmail,
      navigate,
    };
  }

  it('accepts a complete verification link', async () => {
    const { component } = await setup();

    expect(component.validLink()).toBe(true);
  });

  it('does not submit an incomplete link', async () => {
    const { component, verifyEmail } = await setup({ email });

    component.verify();

    expect(component.validLink()).toBe(false);
    expect(verifyEmail).not.toHaveBeenCalled();
  });

  it('rejects an oversized token', async () => {
    const { component } = await setup({
      email,
      token: 'x'.repeat(4097),
    });

    expect(component.validLink()).toBe(false);
  });

  it('rejects an invalid email address', async () => {
    const { component } = await setup({
      email: 'invalid-email',
      token,
    });

    expect(component.validLink()).toBe(false);
  });

  it('removes credentials from the visible URL', async () => {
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

  it('does not display the token in the template', async () => {
    const { fixture } = await setup();

    expect(fixture.nativeElement.textContent)
      .not.toContain(token);
  });

  it('does not automatically consume the token', async () => {
    const { verifyEmail } = await setup();

    expect(verifyEmail).not.toHaveBeenCalled();
  });

  it('submits the exact verification DTO', async () => {
    const { component, verifyEmail } = await setup();

    verifyEmail.mockReturnValue(
      of({ success: true, message: 'Verified.' }),
    );

    component.verify();

    expect(verifyEmail).toHaveBeenCalledWith({ email, token });
    expect(component.completed()).toBe(true);
    expect(component.busy()).toBe(false);
  });

  it('handles an invalid or expired verification link', async () => {
    const { component, verifyEmail } = await setup();

    verifyEmail.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 400 })),
    );

    component.verify();

    expect(component.completed()).toBe(false);
    expect(component.validLink()).toBe(false);
    expect(component.error()).toContain('expired');
  });

  it('allows retry after network failure', async () => {
    const { component, verifyEmail } = await setup();

    verifyEmail.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0 })),
    );

    component.verify();

    expect(component.validLink()).toBe(true);
    expect(component.completed()).toBe(false);
    expect(component.busy()).toBe(false);
  });

  it('prevents duplicate verification requests', async () => {
    const { component, verifyEmail } = await setup();

    const response = new Subject<AuthOperationResponse>();
    verifyEmail.mockReturnValue(response.asObservable());

    component.verify();
    component.verify();

    expect(verifyEmail).toHaveBeenCalledTimes(1);

    response.next({ success: true, message: 'Verified.' });
    response.complete();

    expect(component.completed()).toBe(true);
  });
});
