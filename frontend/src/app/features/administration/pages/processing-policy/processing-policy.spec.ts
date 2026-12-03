import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import {
  beforeEach, describe, expect, it, vi,
} from 'vitest';

import { AuthService } from '../../../../core/auth/auth.service';
import type { UserProfile } from '../../../../core/auth/auth.models';
import { PrivacyApiService } from '../../services/privacy-api.service';
import type { ProcessingPolicyResponse } from '../../models/privacy.models';

import { ProcessingPolicy } from './processing-policy';
import { validatePolicyDraft } from './policy-validation';

describe('ProcessingPolicy', () => {
  const ID = '11111111-1111-4111-8111-111111111111';
  const DATE = '2025-01-01T10:00:00Z';

  const hr: UserProfile = {
    userId: ID,
    fullName: 'Test HR Manager',
    email: 'hr@example.test',
    phoneNumber: null,
    role: 'HRManager',
    emailConfirmed: true,
    isActive: true,
  };

  const policy: ProcessingPolicyResponse = {
    isConfigured: true,
    isRestricted: false,
    realDataProcessingEnabled: false,
    policyId: ID,
    version: 1,
    candidateRetentionDays: 365,
    employmentRetentionDays: 365,
    auditRetentionDays: 365,
    candidateRetentionAction: 'Delete',
    employmentRetentionAction: 'Anonymise',
    auditRetentionAction: 'Anonymise',
    processingPurpose: 'Test processing purpose',
    dataCategories: 'Test data categories',
    providerName: 'Test provider',
    providerRetention: 'Test provider retention',
    providerTrainingAllowed: false,
    providerAccessPolicy: 'Test access policy',
    processingLocation: 'Test location',
    legalHoldPolicy: 'Test legal hold policy',
    approvalReference: 'Test approval reference',
    approvedByUserId: ID,
    approvedAtUtc: DATE,
    recordedByUserId: ID,
    createdAtUtc: DATE,
  };

  const profile = signal<UserProfile | null>(hr);

  const api = {
    getProcessingPolicy: vi.fn(),
    updateProcessingPolicy: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    profile.set(hr);

    api.getProcessingPolicy.mockReturnValue(of(policy));

    api.updateProcessingPolicy.mockReturnValue(
      of({ ...policy, version: 2 }),
    );

    await TestBed.configureTestingModule({
      imports: [ProcessingPolicy],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { profile } },
        { provide: PrivacyApiService, useValue: api },
      ],
    }).compileComponents();
  });

  function create() {
    const fixture = TestBed.createComponent(ProcessingPolicy);
    fixture.detectChanges();
    return fixture;
  }


  describe('Governance navigation permissions', () => {
    function links(fixture: ReturnType<typeof create>) {
      return Array.from(
        (fixture.nativeElement as HTMLElement)
          .querySelectorAll<HTMLAnchorElement>(
            '.governance-navigation a'
          )
      ).map(link => link.getAttribute('href'));
    }

    it('shows both links for authorized HR', () => {
      expect(links(create())).toEqual([
        '/workspace/administration/retention-management',
        '/workspace/administration/legal-holds',
      ]);
    });

    it('hides links for ordinary HR', () => {
      api.getProcessingPolicy.mockReturnValue(of({
        ...policy,
        isRestricted: true,
      }));

      expect(links(create())).toEqual([]);
    });

    it.each([
      'CEO', 'Employee', 'Candidate',
    ] as const)('hides governance links for %s', role => {
      profile.set({ ...hr, role });

      api.getProcessingPolicy.mockReturnValue(of({
        ...policy,
        isRestricted: true,
      }));

      expect(links(create())).toEqual([]);
    });

    it('rejects unexpected unrestricted CEO access', () => {
      profile.set({ ...hr, role: 'CEO' });
      expect(links(create())).toEqual([]);
    });

    it('hides links for anonymous users', () => {
      profile.set(null);
      expect(links(create())).toEqual([]);
    });

    it('hides links for inactive accounts', () => {
      profile.set({ ...hr, isActive: false });
      expect(links(create())).toEqual([]);
    });

    it('hides links for unverified accounts', () => {
      profile.set({ ...hr, emailConfirmed: false });
      expect(links(create())).toEqual([]);
    });

    it('hides links while permission is loading', () => {
      const pending = new Subject<ProcessingPolicyResponse>();

      api.getProcessingPolicy.mockReturnValue(pending);

      const fixture = create();

      expect(links(fixture)).toEqual([]);

      pending.next(policy);
      pending.complete();
      fixture.detectChanges();

      expect(links(fixture)).toHaveLength(2);
    });

    it('hides links when permission retrieval fails', () => {
      api.getProcessingPolicy.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 403 })),
      );

      expect(links(create())).toEqual([]);
    });

    it('removes governance links after logout', () => {
      const fixture = create();

      expect(links(fixture)).toHaveLength(2);

      profile.set(null);
      fixture.detectChanges();

      expect(links(fixture)).toEqual([]);
    });

    it('removes governance links after permission refresh', () => {
      const fixture = create();

      expect(links(fixture)).toHaveLength(2);

      api.getProcessingPolicy.mockReturnValue(of({
        ...policy,
        isRestricted: true,
      }));

      fixture.componentInstance.load();
      fixture.detectChanges();

      expect(links(fixture)).toEqual([]);
    });

    it('hides governance links during policy editing', () => {
      const fixture = create();

      fixture.componentInstance.beginEdit();
      fixture.detectChanges();

      expect(links(fixture)).toEqual([]);

      fixture.componentInstance.cancel();
      fixture.detectChanges();

      expect(links(fixture)).toHaveLength(2);
    });
  });

  function prepare(component: ProcessingPolicy): void {
    component.beginEdit();

    component.draft.approvalReference = 'New test approval';
    component.draft.approvedByUserId = ID;
    component.draft.approvedAtUtc = '2025-01-01T10:00';
    component.confirmed = true;
  }

  it('loads the authorized processing policy', () => {
    const component = create().componentInstance;

    expect(api.getProcessingPolicy).toHaveBeenCalledTimes(1);
    expect(component.visiblePolicy()).toEqual(policy);
    expect(component.canEdit()).toBe(true);
  });

  it.each([
    'CEO', 'Employee', 'Candidate',
  ] as const)('restricts policy details for %s', role => {
    profile.set({ ...hr, role });

    api.getProcessingPolicy.mockReturnValue(of({
      ...policy,
      isRestricted: true,
    }));

    const component = create().componentInstance;

    expect(component.visiblePolicy()?.version).toBe(1);
    expect(component.visiblePolicy()?.providerName).toBeNull();
    expect(component.visiblePolicy()?.approvedByUserId).toBeNull();
    expect(component.visiblePolicy()?.processingPurpose).toBeNull();
    expect(component.canEdit()).toBe(false);

    component.beginEdit();
    component.submit();

    expect(api.updateProcessingPolicy).not.toHaveBeenCalled();
  });

  it('restricts HR without governance permission', () => {
    api.getProcessingPolicy.mockReturnValue(of({
      ...policy,
      isRestricted: true,
    }));

    const component = create().componentInstance;

    expect(component.canEdit()).toBe(false);
    expect(component.visiblePolicy()?.providerName).toBeNull();
  });

  it('rejects unrestricted data returned to CEO', () => {
    profile.set({ ...hr, role: 'CEO' });

    const component = create().componentInstance;

    expect(component.visiblePolicy()).toBeNull();
    expect(component.canEdit()).toBe(false);
  });

  it('blocks anonymous access', () => {
    profile.set(null);

    const component = create().componentInstance;

    expect(component.visiblePolicy()).toBeNull();
    expect(api.getProcessingPolicy).not.toHaveBeenCalled();
  });

  it('blocks inactive accounts', () => {
    profile.set({ ...hr, isActive: false });

    expect(create().componentInstance.canEdit()).toBe(false);
    expect(api.getProcessingPolicy).not.toHaveBeenCalled();
  });

  it('blocks unverified accounts', () => {
    profile.set({ ...hr, emailConfirmed: false });

    expect(create().componentInstance.canEdit()).toBe(false);
    expect(api.getProcessingPolicy).not.toHaveBeenCalled();
  });

  it('rejects unexpected real processing access', () => {
    api.getProcessingPolicy.mockReturnValue(of({
      ...policy,
      realDataProcessingEnabled: true,
    }));

    const component = create().componentInstance;

    expect(component.visiblePolicy()).toBeNull();
    expect(component.canEdit()).toBe(false);
  });

  it('rejects an invalid configured version', () => {
    api.getProcessingPolicy.mockReturnValue(of({
      ...policy,
      version: 0,
    }));

    expect(create().componentInstance.visiblePolicy()).toBeNull();
  });

  it('requires fresh approval evidence when editing', () => {
    const component = create().componentInstance;

    component.beginEdit();

    expect(component.editing()).toBe(true);
    expect(component.confirmed).toBe(false);
    expect(component.draft.approvalReference).toBe('');
    expect(component.draft.approvedByUserId).toBe('');
    expect(component.draft.approvedAtUtc).toBe('');
  });

  it('requires explicit confirmation', () => {
    const component = create().componentInstance;

    prepare(component);
    component.confirmed = false;
    component.submit();

    expect(api.updateProcessingPolicy).not.toHaveBeenCalled();
  });

  it('rejects invalid retention days', () => {
    const component = create().componentInstance;

    prepare(component);
    component.draft.candidateRetentionDays = 0;
    component.submit();

    expect(api.updateProcessingPolicy).not.toHaveBeenCalled();
  });

  it('rejects missing approval evidence', () => {
    const component = create().componentInstance;

    prepare(component);
    component.draft.approvalReference = '';
    component.submit();

    expect(api.updateProcessingPolicy).not.toHaveBeenCalled();
  });

  it('rejects an invalid approver identifier', () => {
    const component = create().componentInstance;

    prepare(component);
    component.draft.approvedByUserId = 'invalid';
    component.submit();

    expect(api.updateProcessingPolicy).not.toHaveBeenCalled();
  });

  it('rejects an invalid approval date', () => {
    const component = create().componentInstance;

    prepare(component);
    component.draft.approvedAtUtc = 'invalid';
    component.submit();

    expect(api.updateProcessingPolicy).not.toHaveBeenCalled();
  });

  it('validates policy draft and expected version', () => {
    const component = create().componentInstance;

    prepare(component);

    const result = validatePolicyDraft(component.draft, 1);

    expect(result.valid).toBe(true);

    if (result.valid) {
      expect(result.request.expectedVersion).toBe(1);
      expect(result.request.approvedAtUtc)
        .toBe('2025-01-01T10:00:00Z');
    }
  });

  it('rejects a negative expected version', () => {
    const component = create().componentInstance;

    prepare(component);

    expect(validatePolicyDraft(component.draft, -1).valid)
      .toBe(false);
  });

  it('saves the next verified policy version', () => {
    const component = create().componentInstance;

    prepare(component);
    component.submit();

    expect(api.updateProcessingPolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedVersion: 1,
        approvalReference: 'New test approval',
        approvedByUserId: ID,
      }),
    );

    expect(component.visiblePolicy()?.version).toBe(2);
    expect(component.editing()).toBe(false);
    expect(component.confirmed).toBe(false);
    expect(component.success()).toContain('saved');
  });

  it('rejects an unexpected returned version', () => {
    api.updateProcessingPolicy.mockReturnValue(
      of({ ...policy, version: 3 }),
    );

    const component = create().componentInstance;

    prepare(component);
    component.submit();

    expect(component.visiblePolicy()).toBeNull();
    expect(component.refreshRequired()).toBe(true);
    expect(component.success()).toBe('');
  });

  it.each([0, 401, 403, 409, 500])(
    'requires refresh after HTTP %s',
    status => {
      api.updateProcessingPolicy.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status })),
      );

      const component = create().componentInstance;

      prepare(component);
      component.submit();

      expect(component.refreshRequired()).toBe(true);
      expect(component.visiblePolicy()).toBeNull();
      expect(component.canEdit()).toBe(false);
      expect(component.success()).toBe('');
    },
  );

  it('prevents duplicate pending updates', () => {
    const pending = new Subject<ProcessingPolicyResponse>();

    api.updateProcessingPolicy.mockReturnValue(pending);

    const component = create().componentInstance;

    prepare(component);
    component.submit();
    component.submit();

    expect(api.updateProcessingPolicy).toHaveBeenCalledTimes(1);
    expect(component.saving()).toBe(true);

    pending.next({ ...policy, version: 2 });
    pending.complete();

    expect(component.saving()).toBe(false);
  });

  it('clears the edit draft when cancelled', () => {
    const component = create().componentInstance;

    prepare(component);
    component.cancel();

    expect(component.editing()).toBe(false);
    expect(component.confirmed).toBe(false);
    expect(component.draft.approvalReference).toBe('');
  });

  it('ignores pending policy responses after logout', () => {
    const pending = new Subject<ProcessingPolicyResponse>();

    api.getProcessingPolicy.mockReturnValue(pending);

    const fixture = create();
    const component = fixture.componentInstance;

    profile.set(null);
    fixture.detectChanges();

    pending.next(policy);
    pending.complete();

    expect(component.visiblePolicy()).toBeNull();
    expect(component.canEdit()).toBe(false);
  });

  it('ignores pending updates after logout', () => {
    const pending = new Subject<ProcessingPolicyResponse>();

    api.updateProcessingPolicy.mockReturnValue(pending);

    const fixture = create();
    const component = fixture.componentInstance;

    prepare(component);
    component.submit();

    profile.set(null);
    fixture.detectChanges();

    pending.next({ ...policy, version: 2 });
    pending.complete();

    expect(component.visiblePolicy()).toBeNull();
    expect(component.success()).toBe('');
  });
});
