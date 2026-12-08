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
  LegalHoldResponse,
  ProcessingPolicyResponse,
} from '../../models/privacy.models';

import { LegalHolds } from './legal-holds';

describe('LegalHolds', () => {
  const SUBJECT = '11111111-1111-4111-8111-111111111111';
  const HOLD = '22222222-2222-4222-8222-222222222222';
  const OTHER = '33333333-3333-4333-8333-333333333333';

  const DATE = '2026-12-01T10:00:00Z';
  const UPDATED = '2026-12-02T10:00:00Z';

  const VERSION = 'AAAAAAAAAAE=';
  const NEXT_VERSION = 'AAAAAAAAAAI=';

  const hr: UserProfile = {
    userId: OTHER,
    fullName: 'Test HR Manager',
    email: 'hr@example.test',
    phoneNumber: null,
    role: 'HRManager',
    emailConfirmed: true,
    isActive: true,
  };

  const policy: ProcessingPolicyResponse = {
    isConfigured: false,
    isRestricted: false,
    realDataProcessingEnabled: false,
    policyId: null,
    version: null,
    candidateRetentionDays: null,
    employmentRetentionDays: null,
    auditRetentionDays: null,
    candidateRetentionAction: null,
    employmentRetentionAction: null,
    auditRetentionAction: null,
    processingPurpose: null,
    dataCategories: null,
    providerName: null,
    providerRetention: null,
    providerTrainingAllowed: null,
    providerAccessPolicy: null,
    processingLocation: null,
    legalHoldPolicy: null,
    approvalReference: null,
    approvedByUserId: null,
    approvedAtUtc: null,
    recordedByUserId: null,
    createdAtUtc: null,
  };

  const hold: LegalHoldResponse = {
    legalHoldId: HOLD,
    subjectId: SUBJECT,
    scope: 'All',
    isActive: true,
    createdAtUtc: DATE,
    updatedAtUtc: null,
    releasedAtUtc: null,
    rowVersion: VERSION,
  };

  const profile = signal<UserProfile | null>(hr);

  const api = {
    getProcessingPolicy: vi.fn(),
    upsertLegalHold: vi.fn(),
    releaseLegalHold: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();

    profile.set(hr);

    api.getProcessingPolicy.mockReturnValue(of(policy));
    api.upsertLegalHold.mockReturnValue(of(hold));

    api.releaseLegalHold.mockReturnValue(of({
      ...hold,
      isActive: false,
      updatedAtUtc: UPDATED,
      releasedAtUtc: UPDATED,
      rowVersion: NEXT_VERSION,
    }));

    await TestBed.configureTestingModule({
      imports: [LegalHolds],
      providers: [
        {
          provide: AuthService,
          useValue: { profile },
        },
        {
          provide: PrivacyApiService,
          useValue: api,
        },
      ],
    }).compileComponents();
  });

  function create() {
    const fixture = TestBed.createComponent(LegalHolds);
    fixture.detectChanges();
    return fixture;
  }

  function prepare(component: LegalHolds): void {
    component.subjectId = SUBJECT;
    component.scope = 'All';
    component.reason = 'Authorized test reason';
    component.confirmed = true;
  }

  it('creates the component', () => {
    expect(create().componentInstance).toBeTruthy();
  });

  it('loads governance permission', () => {
    const component = create().componentInstance;

    expect(api.getProcessingPolicy).toHaveBeenCalledTimes(1);
    expect(component.authorized()).toBe(true);
  });

  it.each([
    'CEO', 'Employee', 'Candidate',
  ] as const)('blocks role %s', role => {
    profile.set({ ...hr, role });

    const component = create().componentInstance;

    prepare(component);
    component.saveHold();

    expect(component.authorized()).toBe(false);
    expect(api.upsertLegalHold).not.toHaveBeenCalled();
  });

  it('blocks anonymous access', () => {
    profile.set(null);

    expect(create().componentInstance.authorized())
      .toBe(false);
  });

  it('blocks inactive HR accounts', () => {
    profile.set({ ...hr, isActive: false });

    expect(create().componentInstance.authorized())
      .toBe(false);
  });

  it('blocks unverified HR accounts', () => {
    profile.set({ ...hr, emailConfirmed: false });

    expect(create().componentInstance.authorized())
      .toBe(false);
  });

  it('blocks restricted governance access', () => {
    api.getProcessingPolicy.mockReturnValue(of({
      ...policy,
      isRestricted: true,
    }));

    const component = create().componentInstance;

    prepare(component);
    component.saveHold();

    expect(component.authorized()).toBe(false);
    expect(api.upsertLegalHold).not.toHaveBeenCalled();
  });

  it('rejects unexpected real processing access', () => {
    api.getProcessingPolicy.mockReturnValue(of({
      ...policy,
      realDataProcessingEnabled: true,
    }));

    expect(create().componentInstance.authorized())
      .toBe(false);
  });

  it('requires explicit placement confirmation', () => {
    const component = create().componentInstance;

    prepare(component);
    component.confirmed = false;
    component.saveHold();

    expect(api.upsertLegalHold).not.toHaveBeenCalled();
  });

  it('rejects an invalid subject ID', () => {
    const component = create().componentInstance;

    prepare(component);
    component.subjectId = 'invalid';
    component.saveHold();

    expect(api.upsertLegalHold).not.toHaveBeenCalled();
  });

  it('rejects an invalid reason', () => {
    const component = create().componentInstance;

    prepare(component);
    component.reason = 'ab';
    component.saveHold();

    expect(api.upsertLegalHold).not.toHaveBeenCalled();
  });

  it('places a confirmed legal hold', () => {
    const component = create().componentInstance;

    prepare(component);
    component.saveHold();

    expect(api.upsertLegalHold).toHaveBeenCalledWith(
      SUBJECT,
      {
        scope: 'All',
        reason: 'Authorized test reason',
        rowVersion: null,
      },
    );

    expect(component.hold()).toEqual(hold);
    expect(component.confirmed).toBe(false);
    expect(component.message()).toContain('confirmed');
  });

  it('rejects a response for another subject', () => {
    api.upsertLegalHold.mockReturnValue(of({
      ...hold,
      subjectId: OTHER,
    }));

    const component = create().componentInstance;

    prepare(component);
    component.saveHold();

    expect(component.hold()).toBeNull();
    expect(component.authorized()).toBe(false);
    expect(component.message()).toBe('');
  });

  it('uses verified RowVersion when updating', () => {
    const component = create().componentInstance;

    prepare(component);
    component.saveHold();

    api.upsertLegalHold.mockReturnValue(of({
      ...hold,
      scope: 'Audit',
      updatedAtUtc: UPDATED,
      rowVersion: NEXT_VERSION,
    }));

    component.scope = 'Audit';
    component.reason = 'Authorized update';
    component.confirmed = true;
    component.saveHold();

    expect(api.upsertLegalHold).toHaveBeenLastCalledWith(
      SUBJECT,
      {
        scope: 'Audit',
        reason: 'Authorized update',
        rowVersion: VERSION,
      },
    );

    expect(component.hold()?.rowVersion)
      .toBe(NEXT_VERSION);
  });

  it('requires explicit release confirmation', () => {
    const component = create().componentInstance;

    prepare(component);
    component.saveHold();

    component.releaseReason = 'Authorized release';
    component.releaseConfirmed = false;
    component.releaseHold();

    expect(api.releaseLegalHold).not.toHaveBeenCalled();
  });

  it('releases using verified version evidence', () => {
    const component = create().componentInstance;

    prepare(component);
    component.saveHold();

    component.releaseReason = 'Authorized release';
    component.releaseConfirmed = true;
    component.releaseHold();

    expect(api.releaseLegalHold).toHaveBeenCalledWith(
      SUBJECT,
      {
        reason: 'Authorized release',
        rowVersion: VERSION,
      },
    );

    expect(component.hold()?.isActive).toBe(false);
    expect(component.message()).toContain('No data deletion');
  });

  it('rejects release without an active hold', () => {
    const component = create().componentInstance;

    component.releaseReason = 'Authorized release';
    component.releaseConfirmed = true;
    component.releaseHold();

    expect(api.releaseLegalHold).not.toHaveBeenCalled();
  });

  it('clears evidence after a conflict', () => {
    const component = create().componentInstance;

    prepare(component);
    component.saveHold();

    api.releaseLegalHold.mockReturnValue(
      throwError(() => new HttpErrorResponse({
        status: 409,
      })),
    );

    component.releaseReason = 'Authorized release';
    component.releaseConfirmed = true;
    component.releaseHold();

    expect(component.hold()).toBeNull();
    expect(component.authorized()).toBe(false);
    expect(component.error()).toContain('conflicts');
  });

  it('prevents duplicate pending requests', () => {
    const pending = new Subject<LegalHoldResponse>();

    api.upsertLegalHold.mockReturnValue(pending);

    const component = create().componentInstance;

    prepare(component);
    component.saveHold();
    component.saveHold();

    expect(api.upsertLegalHold).toHaveBeenCalledTimes(1);
    expect(component.busy()).toBe(true);

    pending.next(hold);
    pending.complete();

    expect(component.busy()).toBe(false);
  });

  it('ignores a response after logout', () => {
    const pending = new Subject<LegalHoldResponse>();

    api.upsertLegalHold.mockReturnValue(pending);

    const fixture = create();
    const component = fixture.componentInstance;

    prepare(component);
    component.saveHold();

    profile.set(null);
    fixture.detectChanges();

    pending.next(hold);
    pending.complete();

    expect(component.hold()).toBeNull();
    expect(component.authorized()).toBe(false);
  });

  it('clears evidence when starting a new request', () => {
    const component = create().componentInstance;

    prepare(component);
    component.saveHold();
    component.startNew();

    expect(component.hold()).toBeNull();
    expect(component.subjectId).toBe('');
    expect(component.confirmed).toBe(false);
    expect(component.releaseConfirmed).toBe(false);
  });
});
