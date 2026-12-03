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

import type {
  ProcessingPolicyResponse,
  RetentionPreviewResponse,
  RetentionRunResponse,
  RetentionAuthorizationResult,
} from '../../models/privacy.models';

import { RetentionManagement } from './retention-management';

describe('RetentionManagement', () => {
  const ID = '11111111-1111-4111-8111-111111111111';
  const OTHER = '22222222-2222-4222-8222-222222222222';

  const DATE = '2026-12-02T10:00:00Z';
  const CUTOFF = '2025-12-02T10:00:00Z';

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
    processingPurpose: 'Test purpose',
    dataCategories: 'Test categories',
    providerName: 'Test provider',
    providerRetention: 'Test retention',
    providerTrainingAllowed: false,
    providerAccessPolicy: 'Test access policy',
    processingLocation: 'Test location',
    legalHoldPolicy: 'Test legal hold policy',
    approvalReference: 'Test approval',
    approvedByUserId: ID,
    approvedAtUtc: DATE,
    recordedByUserId: ID,
    createdAtUtc: DATE,
  };

  const preview: RetentionPreviewResponse = {
    policyVersion: 1,
    dataCategory: 'Candidate',
    action: 'Delete',
    cutoffUtc: CUTOFF,
    maxRecords: 100,
    eligibleCount: null,
    heldCount: null,
    canExecute: false,
    status: 'Blocked',
    blockReason: 'retention_integration_pending',
  };

  const run: RetentionRunResponse = {
    runId: ID,
    policyVersion: 1,
    dataCategory: 'Candidate',
    action: 'Delete',
    status: 'Blocked',
    maxRecords: 100,
    eligibleCount: null,
    processedCount: 0,
    heldCount: null,
    failedCount: 0,
    cutoffUtc: CUTOFF,
    createdAtUtc: DATE,
    startedAtUtc: null,
    completedAtUtc: DATE,
    resultCode: 'retention_integration_pending',
  };

  const blocked: RetentionAuthorizationResult = {
    kind: 'blocked',
    code: 'retention_integration_pending',
    run,
  };

  const profile = signal<UserProfile | null>(hr);

  const api = {
    getProcessingPolicy: vi.fn(),
    previewRetention: vi.fn(),
    createRetentionRun: vi.fn(),
    getRetentionRun: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    profile.set(hr);

    api.getProcessingPolicy.mockReturnValue(of(policy));
    api.previewRetention.mockReturnValue(of(preview));
    api.createRetentionRun.mockReturnValue(of(blocked));
    api.getRetentionRun.mockReturnValue(of(run));

    await TestBed.configureTestingModule({
      imports: [RetentionManagement],
      providers: [
        { provide: AuthService, useValue: { profile } },
        { provide: PrivacyApiService, useValue: api },
      ],
    }).compileComponents();
  });

  function create() {
    const fixture = TestBed.createComponent(RetentionManagement);
    fixture.detectChanges();
    return fixture;
  }

  function prepare(component: RetentionManagement): void {
    component.category = 'Candidate';
    component.maxRecords = 100;
    component.requestPreview();
  }

  function authorize(component: RetentionManagement): void {
    component.reason = 'Authorized test reason';
    component.confirmed = true;
    component.recordAuthorization();
  }

  it('loads the authorized policy', () => {
    const component = create().componentInstance;

    expect(component.authorized()).toBe(true);
    expect(component.canPreview()).toBe(true);
    expect(component.policy()?.version).toBe(1);
  });

  it.each([
    'CEO', 'Employee', 'Candidate',
  ] as const)('blocks retention access for %s', role => {
    profile.set({ ...hr, role });

    const component = create().componentInstance;

    prepare(component);
    authorize(component);

    expect(component.authorized()).toBe(false);
    expect(api.getProcessingPolicy).not.toHaveBeenCalled();
    expect(api.previewRetention).not.toHaveBeenCalled();
    expect(api.createRetentionRun).not.toHaveBeenCalled();
  });

  it('blocks anonymous access', () => {
    profile.set(null);

    expect(create().componentInstance.authorized()).toBe(false);
  });

  it('blocks inactive HR accounts', () => {
    profile.set({ ...hr, isActive: false });

    expect(create().componentInstance.authorized()).toBe(false);
  });

  it('blocks unverified HR accounts', () => {
    profile.set({ ...hr, emailConfirmed: false });

    expect(create().componentInstance.authorized()).toBe(false);
  });

  it('blocks restricted governance access', () => {
    api.getProcessingPolicy.mockReturnValue(of({
      ...policy,
      isRestricted: true,
    }));

    const component = create().componentInstance;

    prepare(component);

    expect(component.authorized()).toBe(false);
    expect(api.previewRetention).not.toHaveBeenCalled();
  });

  it('blocks preview without a configured policy', () => {
    api.getProcessingPolicy.mockReturnValue(of({
      ...policy,
      isConfigured: false,
      version: null,
    }));

    const component = create().componentInstance;

    expect(component.canPreview()).toBe(false);
    prepare(component);

    expect(api.previewRetention).not.toHaveBeenCalled();
  });

  it('rejects unexpected real processing access', () => {
    api.getProcessingPolicy.mockReturnValue(of({
      ...policy,
      realDataProcessingEnabled: true,
    }));

    expect(create().componentInstance.authorized()).toBe(false);
  });

  it.each([0, 1001, 1.5, null])(
    'rejects invalid batch size %s',
    maxRecords => {
      const component = create().componentInstance;

      component.category = 'Candidate';
      component.maxRecords = maxRecords;
      component.requestPreview();

      expect(api.previewRetention).not.toHaveBeenCalled();
    },
  );

  it('rejects an invalid category', () => {
    const component = create().componentInstance;

    component.category = 'All';
    component.maxRecords = 100;
    component.requestPreview();

    expect(api.previewRetention).not.toHaveBeenCalled();
  });

  it('loads a verified blocked preview', () => {
    const component = create().componentInstance;

    prepare(component);

    expect(api.previewRetention).toHaveBeenCalledWith({
      policyVersion: 1,
      dataCategory: 'Candidate',
      maxRecords: 100,
    });

    expect(component.preview()).toEqual(preview);
    expect(component.preview()?.eligibleCount).toBeNull();
    expect(component.preview()?.canExecute).toBe(false);
  });

  it('rejects unexpected executable preview evidence', () => {
    api.previewRetention.mockReturnValue(of({
      ...preview,
      canExecute: true,
    }));

    const component = create().componentInstance;

    prepare(component);

    expect(component.preview()).toBeNull();
    expect(component.error()).toContain('could not be verified');
  });

  it('rejects a mismatched preview version', () => {
    api.previewRetention.mockReturnValue(of({
      ...preview,
      policyVersion: 2,
    }));

    const component = create().componentInstance;

    prepare(component);

    expect(component.preview()).toBeNull();
  });

  it('requires a preview before authorization', () => {
    const component = create().componentInstance;

    authorize(component);

    expect(api.createRetentionRun).not.toHaveBeenCalled();
  });

  it('requires explicit authorization confirmation', () => {
    const component = create().componentInstance;

    prepare(component);
    component.reason = 'Authorized test reason';
    component.confirmed = false;
    component.recordAuthorization();

    expect(api.createRetentionRun).not.toHaveBeenCalled();
  });

  it('rejects an invalid authorization reason', () => {
    const component = create().componentInstance;

    prepare(component);
    component.reason = 'ab';
    component.confirmed = true;
    component.recordAuthorization();

    expect(api.createRetentionRun).not.toHaveBeenCalled();
  });

  it('invalidates preview when inputs change', () => {
    const component = create().componentInstance;

    prepare(component);

    component.maxRecords = 200;
    component.changePreviewInputs();

    expect(component.preview()).toBeNull();
    expect(component.confirmed).toBe(false);

    authorize(component);

    expect(api.createRetentionRun).not.toHaveBeenCalled();
  });

  it('rejects changed inputs even without a change event', () => {
    const component = create().componentInstance;

    prepare(component);
    component.maxRecords = 200;
    authorize(component);

    expect(api.createRetentionRun).not.toHaveBeenCalled();
    expect(component.preview()).toBeNull();
  });

  it('records blocked authorization without claiming execution', () => {
    const component = create().componentInstance;

    prepare(component);
    authorize(component);

    expect(api.createRetentionRun).toHaveBeenCalledWith({
      policyVersion: 1,
      dataCategory: 'Candidate',
      maxRecords: 100,
      authorizationReason: 'Authorized test reason',
      confirmAuthorization: true,
    });

    expect(component.run()).toEqual(run);
    expect(component.lookupId).toBe(ID);
    expect(component.message()).toContain('No records were processed');
    expect(component.preview()).toBeNull();
    expect(component.confirmed).toBe(false);
  });

  it('rejects unexpected accepted execution', () => {
    api.createRetentionRun.mockReturnValue(of({
      kind: 'accepted',
      run,
    }));

    const component = create().componentInstance;

    prepare(component);
    authorize(component);

    expect(component.run()).toBeNull();
    expect(component.message()).toBe('');
  });

  it('rejects contradictory processed counts', () => {
    api.createRetentionRun.mockReturnValue(of({
      ...blocked,
      run: { ...run, processedCount: 1 },
    }));

    const component = create().componentInstance;

    prepare(component);
    authorize(component);

    expect(component.run()).toBeNull();
    expect(component.message()).toBe('');
  });

  it('does not reuse consumed preview evidence', () => {
    const component = create().componentInstance;

    prepare(component);
    authorize(component);
    authorize(component);

    expect(api.createRetentionRun).toHaveBeenCalledTimes(1);
  });

  it('looks up the exact requested run', () => {
    const component = create().componentInstance;

    component.lookupId = ID;
    component.lookupRun();

    expect(api.getRetentionRun).toHaveBeenCalledWith(ID);
    expect(component.run()).toEqual(run);
  });

  it('rejects an invalid run identifier', () => {
    const component = create().componentInstance;

    component.lookupId = 'invalid';
    component.lookupRun();

    expect(api.getRetentionRun).not.toHaveBeenCalled();
  });

  it('rejects a mismatched run response', () => {
    api.getRetentionRun.mockReturnValue(of({
      ...run,
      runId: OTHER,
    }));

    const component = create().componentInstance;

    component.lookupId = ID;
    component.lookupRun();

    expect(component.run()).toBeNull();
  });

  it('clears governance evidence after a conflict', () => {
    api.createRetentionRun.mockReturnValue(
      throwError(() => new HttpErrorResponse({
        status: 409,
      })),
    );

    const component = create().componentInstance;

    prepare(component);
    authorize(component);

    expect(component.authorized()).toBe(false);
    expect(component.run()).toBeNull();
    expect(component.preview()).toBeNull();
  });

  it('prevents duplicate pending authorization', () => {
    const pending = new Subject<RetentionAuthorizationResult>();

    api.createRetentionRun.mockReturnValue(pending);

    const component = create().componentInstance;

    prepare(component);
    authorize(component);
    authorize(component);

    expect(api.createRetentionRun).toHaveBeenCalledTimes(1);
    expect(component.busy()).toBe(true);

    pending.next(blocked);
    pending.complete();

    expect(component.busy()).toBe(false);
  });

  it('ignores pending preview responses after logout', () => {
    const pending = new Subject<RetentionPreviewResponse>();

    api.previewRetention.mockReturnValue(pending);

    const fixture = create();
    const component = fixture.componentInstance;

    prepare(component);

    profile.set(null);
    fixture.detectChanges();

    pending.next(preview);
    pending.complete();

    expect(component.preview()).toBeNull();
    expect(component.authorized()).toBe(false);
  });

  it('ignores pending authorization after logout', () => {
    const pending = new Subject<RetentionAuthorizationResult>();

    api.createRetentionRun.mockReturnValue(pending);

    const fixture = create();
    const component = fixture.componentInstance;

    prepare(component);
    authorize(component);

    profile.set(null);
    fixture.detectChanges();

    pending.next(blocked);
    pending.complete();

    expect(component.run()).toBeNull();
    expect(component.message()).toBe('');
    expect(component.authorized()).toBe(false);
  });
});
