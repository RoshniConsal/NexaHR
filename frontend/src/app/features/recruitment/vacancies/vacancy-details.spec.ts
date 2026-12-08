import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import type { AppRole } from '../../../core/auth/auth.models';
import { VacancyDetails } from './vacancy-details';
import { VacancyService } from './vacancy.service';
import { TEST_INTERVIEW_CRITERION, TEST_VACANCY, testHistory } from './vacancy-test-data';

describe('VacancyDetails', () => {
  const profile = signal<{ role: AppRole }>({
    role: 'HRManager',
  });

  const api = {
    getDetails: vi.fn(),
    getRevisions: vi.fn(),
    submit: vi.fn(),
  };

  const route = {
    snapshot: {
      paramMap: convertToParamMap({
        vacancyId: TEST_VACANCY.vacancyId,
      }),
    },
  };

  function render(role: AppRole = 'HRManager') {
    profile.set({ role });

    const fixture = TestBed.createComponent(VacancyDetails);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    vi.resetAllMocks();

    route.snapshot.paramMap = convertToParamMap({
      vacancyId: TEST_VACANCY.vacancyId,
    });

    api.getDetails.mockReturnValue(of(TEST_VACANCY));
    api.getRevisions.mockReturnValue(of(testHistory()));

    api.submit.mockReturnValue(
      of({
        success: true,
        code: 'submitted',
        message: 'Submitted',
        vacancy: {
          ...TEST_VACANCY,
          status: 'PendingApproval',
        },
      }),
    );

    TestBed.configureTestingModule({
      imports: [VacancyDetails],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: route },
        { provide: AuthService, useValue: { profile } },
        { provide: VacancyService, useValue: api },
      ],
    });
  });

  it('loads vacancy details and revision history', () => {
    const fixture = render();

    expect(api.getDetails).toHaveBeenCalledWith(TEST_VACANCY.vacancyId);
    expect(api.getRevisions).toHaveBeenCalledWith(TEST_VACANCY.vacancyId);
    expect(fixture.nativeElement.textContent).toContain('Software Engineer');
    expect(fixture.nativeElement.textContent).toContain('Revision history');
  });

  it('allows HR to edit and submit a draft', () => {
    const component = render().componentInstance;

    expect(component.canEdit()).toBe(true);
    expect(component.canSubmit()).toBe(true);
  });

  it('prevents CEO editing and submission', () => {
    const component = render('CEO').componentInstance;

    expect(component.canEdit()).toBe(false);
    expect(component.canSubmit()).toBe(false);

    component.requestSubmission();
    component.submit();

    expect(api.submit).not.toHaveBeenCalled();
  });

  it('requires explicit submission confirmation', () => {
    const component = render().componentInstance;

    component.submit();

    expect(api.submit).not.toHaveBeenCalled();
  });

  it('supports cancelling submission', () => {
    const component = render().componentInstance;

    component.requestSubmission();
    component.cancelSubmission();
    component.submit();

    expect(component.confirming()).toBe(false);
    expect(api.submit).not.toHaveBeenCalled();
  });

  it('submits the exact reviewed revision and reloads', () => {
    const readyDraft = { ...TEST_VACANCY, criteria: [TEST_INTERVIEW_CRITERION] };
    api.getDetails.mockReturnValue(of(readyDraft));
    api.getRevisions.mockReturnValue(of(testHistory(readyDraft)));
    const component = render().componentInstance;

    component.requestSubmission();

    const pending = {
      ...readyDraft,
      status: 'PendingApproval' as const,
      submittedAtUtc: '2026-12-02T00:00:00Z',
    };

    api.getDetails.mockReturnValue(of(pending));
    api.getRevisions.mockReturnValue(of(testHistory(pending)));

    component.submit();

    expect(api.submit).toHaveBeenCalledWith(TEST_VACANCY.vacancyId, {
      vacancyRevisionId: TEST_VACANCY.vacancyRevisionId,
      rowVersion: TEST_VACANCY.rowVersion,
      revisionRowVersion: TEST_VACANCY.revisionRowVersion,
    });

    expect(component.success()).not.toBe('');
    expect(component.vacancy()?.status).toBe('PendingApproval');
    expect(component.canEdit()).toBe(false);
    expect(component.canSubmit()).toBe(false);
  });

  it('blocks submission when history and details disagree', () => {
    api.getRevisions.mockReturnValue(
      of({
        ...testHistory(),
        currentRevisionId: 'different-revision',
      }),
    );

    const component = render().componentInstance;

    expect(component.stale()).toBe(true);
    expect(component.canSubmit()).toBe(false);
  });

  it('blocks submission when revision row versions differ', () => {
    const history = testHistory();

    history.revisions[0]!.rowVersion = 'AAAAAAAAAAM=';

    api.getRevisions.mockReturnValue(of(history));

    const component = render().componentInstance;

    expect(component.stale()).toBe(true);
    expect(component.canSubmit()).toBe(false);
  });

  it('blocks duplicate submission while saving', () => {
    api.submit.mockReturnValue(new Subject());

    const component = render().componentInstance;

    component.requestSubmission();
    component.submit();
    component.submit();

    expect(api.submit).toHaveBeenCalledTimes(1);
  });

  it('shows scorecard validation while keeping the draft editable', () => {
    const message = 'The interview scorecard must contain between 1 and 100 criteria.';
    api.submit.mockReturnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { message },
    })));
    const component = render().componentInstance;

    component.requestSubmission();
    component.submit();

    expect(component.actionError()).toBe(message);
    expect(component.stale()).toBe(false);
    expect(component.canEdit()).toBe(true);
    expect(component.confirming()).toBe(false);
  });

  it('requires reload after HTTP 409', () => {
    api.submit.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    const component = render().componentInstance;

    component.requestSubmission();
    component.submit();

    expect(component.stale()).toBe(true);
    expect(component.canSubmit()).toBe(false);
    expect(component.actionError()).toContain('Reload');
  });

  it('handles a missing vacancy', () => {
    api.getDetails.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

    const component = render().componentInstance;

    expect(component.error()).toBe('Vacancy not found.');
  });

  it('handles forbidden access', () => {
    api.getDetails.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

    const component = render().componentInstance;

    expect(component.error()).toContain('permission');
  });

  it('rejects an invalid vacancy identifier', () => {
    route.snapshot.paramMap = convertToParamMap({
      vacancyId: 'invalid-id',
    });

    const component = render().componentInstance;

    expect(component.error()).toBe('Invalid vacancy identifier.');
    expect(api.getDetails).not.toHaveBeenCalled();
  });

  // SAFETY REGRESSION TESTS

  it('blocks navigation during submission', () => {
    api.submit.mockReturnValue(new Subject());

    const component = render().componentInstance;

    component.requestSubmission();
    component.submit();

    expect(component.canLeave()).toBe(false);
  });

  it('clears previous submission confirmation on reload', () => {
    const component = render().componentInstance;

    component.requestSubmission();
    component.load();

    expect(component.confirming()).toBe(false);
  });

  it('blocks actions for a mismatched vacancy identity', () => {
    api.getDetails.mockReturnValue(
      of({
        ...TEST_VACANCY,
        vacancyId: 'different-vacancy',
      }),
    );

    const component = render().componentInstance;

    expect(component.stale()).toBe(true);
    expect(component.canEdit()).toBe(false);
    expect(component.canSubmit()).toBe(false);
  });

  it('blocks actions for a mismatched revision number', () => {
    api.getRevisions.mockReturnValue(
      of({
        ...testHistory(),
        currentRevision: 99,
      }),
    );

    const component = render().componentInstance;

    expect(component.stale()).toBe(true);
    expect(component.canSubmit()).toBe(false);
  });
});
