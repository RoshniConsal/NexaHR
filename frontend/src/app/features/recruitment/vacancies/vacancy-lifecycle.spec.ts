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

import { revisionToken, type VacancyDetails as VacancyRecord } from './vacancy.models';

import { TEST_INTERVIEW_CRITERION, TEST_VACANCY, testHistory } from './vacancy-test-data';

describe('Vacancy lifecycle actions', () => {
  const profile = signal<{ role: AppRole }>({
    role: 'HRManager',
  });

  const api = {
    getDetails: vi.fn(),
    getRevisions: vi.fn(),
    submit: vi.fn(),
    decide: vi.fn(),
    publish: vi.fn(),
    close: vi.fn(),
  };

  const pending: VacancyRecord = {
    ...TEST_VACANCY,
    status: 'PendingApproval',
    criteria: [TEST_INTERVIEW_CRITERION],
    submittedAtUtc: '2026-12-02T00:00:00Z',
    submittedByUserId: 'hr-user',
  };

  const approved: VacancyRecord = {
    ...pending,
    status: 'Approved',
    decision: {
      decisionId: 'decision-1',
      vacancyRevisionId: pending.vacancyRevisionId,
      approverUserId: 'ceo-user',
      approverRole: 'CEO',
      decision: 'Approved',
      comment: null,
      atUtc: '2026-12-02T01:00:00Z',
    },
  };

  const published: VacancyRecord = {
    ...approved,
    status: 'Published',
    publishedRevisionId: approved.vacancyRevisionId,
    publishedByUserId: 'hr-user',
    publishedAtUtc: '2026-12-02T02:00:00Z',
  };

  const closed: VacancyRecord = {
    ...published,
    status: 'Closed',
    closedByUserId: 'hr-user',
    closedAtUtc: '2026-12-02T03:00:00Z',
    closureReason: 'Hiring completed.',
  };

  function serverState(item: VacancyRecord) {
    api.getDetails.mockReturnValue(of(item));
    api.getRevisions.mockReturnValue(of(testHistory(item)));
  }

  function response(item: VacancyRecord) {
    return of({
      success: true,
      code: 'success',
      message: 'Operation completed.',
      vacancy: item,
    });
  }

  function render(role: AppRole, item: VacancyRecord) {
    profile.set({ role });
    serverState(item);

    const fixture = TestBed.createComponent(VacancyDetails);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    vi.resetAllMocks();

    api.decide.mockReturnValue(response(approved));
    api.publish.mockReturnValue(response(published));
    api.close.mockReturnValue(response(closed));

    TestBed.configureTestingModule({
      imports: [VacancyDetails],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({
                vacancyId: TEST_VACANCY.vacancyId,
              }),
            },
          },
        },
        {
          provide: AuthService,
          useValue: { profile },
        },
        {
          provide: VacancyService,
          useValue: api,
        },
      ],
    });
  });

  it('shows the exact pending revision scorecard to the CEO in read-only mode', () => {
    const fixture = render('CEO', {
      ...pending,
      criteria: [
        TEST_INTERVIEW_CRITERION,
        { criterionId: 'flag', kind: 'ReviewFlag', label: 'Internal flag', weight: 0 },
      ],
    });
    const panel = [...(fixture.nativeElement as HTMLElement).querySelectorAll('section')]
      .find((element) => element.querySelector('h2')?.textContent === 'Interview Scorecard');

    expect(panel?.textContent).toContain('Technical Knowledge');
    expect(panel?.textContent).not.toContain('Internal flag');
    expect(panel?.querySelector('input, button')).toBeNull();
    expect(fixture.componentInstance.canDecide()).toBe(true);
    expect(fixture.componentInstance.canEdit()).toBe(false);
  });

  it('allows CEO to decide a pending revision', () => {
    const fixture = render('CEO', pending);
    const component = fixture.componentInstance;

    expect(component.canDecide()).toBe(true);
    expect(component.canPublish()).toBe(false);
    expect(component.canClose()).toBe(false);

    expect(fixture.nativeElement.textContent).toContain('Approve revision');

    expect(fixture.nativeElement.textContent).toContain('Reject revision');
  });

  it('prevents HR from approving a pending revision', () => {
    const component = render('HRManager', pending).componentInstance;

    component.openLifecycleAction('approve');
    component.confirmLifecycleAction();

    expect(component.canDecide()).toBe(false);
    expect(api.decide).not.toHaveBeenCalled();
  });

  it.each(['Candidate', 'Employee'] as const)('prevents %s lifecycle mutations', (role) => {
    const component = render(role, pending).componentInstance;

    component.openLifecycleAction('approve');
    component.confirmLifecycleAction();

    expect(component.canDecide()).toBe(false);
    expect(component.canPublish()).toBe(false);
    expect(component.canClose()).toBe(false);
    expect(api.decide).not.toHaveBeenCalled();
  });

  it('requires explicit confirmation', () => {
    const component = render('CEO', pending).componentInstance;

    component.confirmLifecycleAction();

    expect(api.decide).not.toHaveBeenCalled();
  });

  it('supports cancellation without mutation', () => {
    const component = render('CEO', pending).componentInstance;

    component.openLifecycleAction('approve');
    component.cancelLifecycleAction();
    component.confirmLifecycleAction();

    expect(component.lifecycleAction()).toBeNull();
    expect(api.decide).not.toHaveBeenCalled();
  });

  it('approves the exact submitted revision', () => {
    const component = render('CEO', pending).componentInstance;

    component.openLifecycleAction('approve');

    serverState(approved);
    component.confirmLifecycleAction();

    expect(api.decide).toHaveBeenCalledWith(pending.vacancyId, {
      ...revisionToken(pending),
      decision: 'Approved',
      comment: null,
    });

    expect(component.vacancy()?.status).toBe('Approved');
    expect(component.success()).not.toBe('');
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('trims an optional approval comment', () => {
    const component = render('CEO', pending).componentInstance;

    component.openLifecycleAction('approve');
    component.lifecycleComment.set('  Approved hiring plan.  ');
    component.confirmLifecycleAction();

    expect(api.decide).toHaveBeenCalledWith(
      pending.vacancyId,
      expect.objectContaining({
        decision: 'Approved',
        comment: 'Approved hiring plan.',
      }),
    );
  });

  it('requires a nonblank rejection reason', () => {
    const component = render('CEO', pending).componentInstance;

    component.openLifecycleAction('reject');
    component.lifecycleComment.set('   ');
    component.confirmLifecycleAction();

    expect(api.decide).not.toHaveBeenCalled();
    expect(component.actionError()).toContain('rejection reason');
  });

  it('rejects a revision with its reason', () => {
    const component = render('CEO', pending).componentInstance;

    const rejected: VacancyRecord = {
      ...pending,
      status: 'Rejected',
      decision: {
        ...approved.decision!,
        decision: 'Rejected',
        comment: 'Revise requirements.',
      },
    };

    api.decide.mockReturnValue(response(rejected));

    component.openLifecycleAction('reject');
    component.lifecycleComment.set('Revise requirements.');

    serverState(rejected);
    component.confirmLifecycleAction();

    expect(api.decide).toHaveBeenCalledWith(pending.vacancyId, {
      ...revisionToken(pending),
      decision: 'Rejected',
      comment: 'Revise requirements.',
    });

    expect(component.vacancy()?.status).toBe('Rejected');
  });

  it('rejects comments exceeding 2000 characters', () => {
    const component = render('CEO', pending).componentInstance;

    component.openLifecycleAction('reject');
    component.lifecycleComment.set('x'.repeat(2001));
    component.confirmLifecycleAction();

    expect(api.decide).not.toHaveBeenCalled();
    expect(component.actionError()).toContain('2000');
  });

  it('prevents CEO publication', () => {
    const component = render('CEO', approved).componentInstance;

    component.openLifecycleAction('publish');
    component.confirmLifecycleAction();

    expect(component.canPublish()).toBe(false);
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('allows HR to publish the approved revision', () => {
    const component = render('HRManager', approved).componentInstance;

    expect(component.canPublish()).toBe(true);

    component.openLifecycleAction('publish');

    serverState(published);
    component.confirmLifecycleAction();

    expect(api.publish).toHaveBeenCalledWith(approved.vacancyId, revisionToken(approved));

    expect(component.vacancy()?.status).toBe('Published');
    expect(component.canClose()).toBe(true);
  });

  it('blocks publication without matching CEO approval', () => {
    const component = render('HRManager', {
      ...approved,
      decision: {
        ...approved.decision!,
        vacancyRevisionId: 'different-revision',
      },
    }).componentInstance;

    expect(component.canPublish()).toBe(false);

    component.openLifecycleAction('publish');
    component.confirmLifecycleAction();

    expect(api.publish).not.toHaveBeenCalled();
  });

  it('prevents publication of an unapproved draft', () => {
    const component = render('HRManager', TEST_VACANCY).componentInstance;

    expect(component.canPublish()).toBe(false);

    component.openLifecycleAction('publish');
    component.confirmLifecycleAction();

    expect(api.publish).not.toHaveBeenCalled();
  });

  it('prevents CEO closure', () => {
    const component = render('CEO', published).componentInstance;

    component.openLifecycleAction('close');
    component.confirmLifecycleAction();

    expect(component.canClose()).toBe(false);
    expect(api.close).not.toHaveBeenCalled();
  });

  it('requires a closure reason', () => {
    const component = render('HRManager', published).componentInstance;

    component.openLifecycleAction('close');
    component.confirmLifecycleAction();

    expect(api.close).not.toHaveBeenCalled();
    expect(component.actionError()).toContain('closure reason');
  });

  it('closes the exact published revision', () => {
    const component = render('HRManager', published).componentInstance;

    component.openLifecycleAction('close');
    component.lifecycleComment.set('  Hiring completed.  ');

    serverState(closed);
    component.confirmLifecycleAction();

    expect(api.close).toHaveBeenCalledWith(published.vacancyId, {
      ...revisionToken(published),
      closureReason: 'Hiring completed.',
    });

    expect(component.vacancy()?.status).toBe('Closed');
    expect(component.canClose()).toBe(false);
    expect(component.canEdit()).toBe(false);
  });

  it('blocks closure of a mismatched published revision', () => {
    const component = render('HRManager', {
      ...published,
      publishedRevisionId: 'different-revision',
    }).componentInstance;

    expect(component.canClose()).toBe(false);
  });

  it('blocks duplicate approval requests while saving', () => {
    api.decide.mockReturnValue(new Subject());

    const component = render('CEO', pending).componentInstance;

    component.openLifecycleAction('approve');
    component.confirmLifecycleAction();
    component.confirmLifecycleAction();

    expect(api.decide).toHaveBeenCalledTimes(1);
  });

  it('blocks lifecycle actions for inconsistent revision data', () => {
    const component = render('CEO', pending).componentInstance;

    api.getRevisions.mockReturnValue(
      of({
        ...testHistory(pending),
        currentRevisionId: 'different-revision',
      }),
    );

    component.load();

    expect(component.stale()).toBe(true);
    expect(component.canDecide()).toBe(false);
  });

  it('keeps rejection available after approval fails validation on a legacy revision', () => {
    const message = 'The interview scorecard must contain between 1 and 100 criteria.';
    api.decide.mockReturnValueOnce(throwError(() => new HttpErrorResponse({
      status: 400, error: { message },
    })));
    const component = render('CEO', { ...pending, criteria: [] }).componentInstance;

    component.openLifecycleAction('approve');
    component.confirmLifecycleAction();

    expect(component.stale()).toBe(false);
    expect(component.actionError()).toBe(message);
    component.openLifecycleAction('reject');
    component.lifecycleComment.set('The revision needs an interview scorecard.');
    component.confirmLifecycleAction();

    expect(api.decide).toHaveBeenLastCalledWith(pending.vacancyId, expect.objectContaining({
      ...revisionToken(pending), decision: 'Rejected',
    }));
  });

  it('requires reload after a concurrency conflict', () => {
    api.decide.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    const component = render('CEO', pending).componentInstance;

    component.openLifecycleAction('approve');
    component.confirmLifecycleAction();

    expect(component.stale()).toBe(true);
    expect(component.canDecide()).toBe(false);
    expect(component.actionError()).toContain('Reload');

    component.openLifecycleAction('approve');
    component.confirmLifecycleAction();

    expect(api.decide).toHaveBeenCalledTimes(1);
  });

  it('handles server authorization rejection', () => {
    api.publish.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

    const component = render('HRManager', approved).componentInstance;

    component.openLifecycleAction('publish');
    component.confirmLifecycleAction();

    expect(component.actionError()).toContain('permission');
    expect(component.stale()).toBe(true);
    expect(component.canPublish()).toBe(false);
  });

  it.each([0, 503])('blocks uncertain publication retries after status %i', (status) => {
    api.publish.mockReturnValue(throwError(() => new HttpErrorResponse({ status })));

    const component = render('HRManager', approved).componentInstance;

    component.openLifecycleAction('publish');
    component.confirmLifecycleAction();

    expect(component.stale()).toBe(true);
    expect(component.canPublish()).toBe(false);

    component.openLifecycleAction('publish');
    component.confirmLifecycleAction();

    expect(api.publish).toHaveBeenCalledTimes(1);
  });

  it('does not report success for an unsuccessful response', () => {
    api.decide.mockReturnValue(
      of({
        success: false,
        message: 'Operation rejected.',
        vacancy: null,
      }),
    );

    const component = render('CEO', pending).componentInstance;

    component.openLifecycleAction('approve');
    component.confirmLifecycleAction();

    expect(component.success()).toBe('');
    expect(component.stale()).toBe(true);
    expect(component.actionError()).toContain('Operation rejected.');
  });

  it('prevents all mutations on a closed vacancy', () => {
    const component = render('HRManager', closed).componentInstance;

    expect(component.canEdit()).toBe(false);
    expect(component.canSubmit()).toBe(false);
    expect(component.canPublish()).toBe(false);
    expect(component.canClose()).toBe(false);
  });

  // SAFETY REGRESSION TESTS

  it('clears lifecycle confirmation and comment on reload', () => {
    const component = render('CEO', pending).componentInstance;

    component.openLifecycleAction('reject');
    component.lifecycleComment.set('Old rejection reason');

    component.load();

    expect(component.lifecycleAction()).toBeNull();
    expect(component.lifecycleComment()).toBe('');
    expect(api.decide).not.toHaveBeenCalled();
  });

  it('blocks navigation during lifecycle mutation', () => {
    api.decide.mockReturnValue(new Subject());

    const component = render('CEO', pending).componentInstance;

    component.openLifecycleAction('approve');
    component.confirmLifecycleAction();

    expect(component.canLeave()).toBe(false);
  });
});
