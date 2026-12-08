import {
  provideHttpClient,
} from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';

import type {
  UserProfile,
} from '../../../core/auth/auth.models';

import type {
  ProcessingPolicyResponse,
  UpdateProcessingPolicyRequest,
  RetentionPreviewRequest,
  RetentionPreviewResponse,
  CreateRetentionRunRequest,
  RetentionRunResponse,
  LegalHoldResponse,
  UpsertLegalHoldRequest,
  ReleaseLegalHoldRequest,
} from '../models/privacy.models';

import { PrivacyApiService } from './privacy-api.service';

describe('PrivacyApiService', () => {
  const base = '/api/v1/privacy';

  const actorId =
    '11111111-1111-4111-8111-111111111111';

  const policyId =
    '22222222-2222-4222-8222-222222222222';

  const runId =
    '33333333-3333-4333-8333-333333333333';

  const subjectId =
    '44444444-4444-4444-8444-444444444444';

  const holdId =
    '55555555-5555-4555-8555-555555555555';

  const date = '2026-12-02T10:00:00Z';
  const rowVersion = 'AAAAAAAAAAE=';

  const user: UserProfile = {
    userId: actorId,
    fullName: 'Test HR Manager',
    email: 'hr@example.test',
    phoneNumber: null,
    role: 'HRManager',
    emailConfirmed: true,
    isActive: true,
  };

  const update: UpdateProcessingPolicyRequest = {
    expectedVersion: 1,
    candidateRetentionDays: 365,
    employmentRetentionDays: 730,
    auditRetentionDays: 365,
    candidateRetentionAction: 'Delete',
    employmentRetentionAction: 'Anonymise',
    auditRetentionAction: 'Anonymise',
    processingPurpose: 'Test recruitment purpose',
    dataCategories: 'Test data categories',
    providerName: 'Test provider',
    providerRetention: 'No provider retention',
    providerTrainingAllowed: false,
    providerAccessPolicy: 'Restricted access',
    processingLocation: 'Test location',
    legalHoldPolicy: 'Preserve held records',
    approvalReference: 'TEST-APPROVAL',
    approvedByUserId: actorId,
    approvedAtUtc: date,
  };

  const policy: ProcessingPolicyResponse = {
    isConfigured: true,
    isRestricted: false,
    realDataProcessingEnabled: false,
    policyId,
    version: 1,
    candidateRetentionDays: 365,
    employmentRetentionDays: 730,
    auditRetentionDays: 365,
    candidateRetentionAction: 'Delete',
    employmentRetentionAction: 'Anonymise',
    auditRetentionAction: 'Anonymise',
    processingPurpose: update.processingPurpose,
    dataCategories: update.dataCategories,
    providerName: update.providerName,
    providerRetention: update.providerRetention,
    providerTrainingAllowed: false,
    providerAccessPolicy: update.providerAccessPolicy,
    processingLocation: update.processingLocation,
    legalHoldPolicy: update.legalHoldPolicy,
    approvalReference: update.approvalReference,
    approvedByUserId: actorId,
    approvedAtUtc: date,
    recordedByUserId: actorId,
    createdAtUtc: date,
  };

  const restricted: ProcessingPolicyResponse = {
    isConfigured: true,
    isRestricted: true,
    realDataProcessingEnabled: false,
    policyId: null,
    version: 1,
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

  const previewRequest: RetentionPreviewRequest = {
    dataCategory: 'Candidate',
    policyVersion: 1,
    maxRecords: 100,
  };

  const preview: RetentionPreviewResponse = {
    ...previewRequest,
    action: 'Delete',
    cutoffUtc: null,
    eligibleCount: null,
    heldCount: null,
    canExecute: false,
    status: 'Blocked',
    blockReason: 'retention_integration_pending',
  };

  const authorization: CreateRetentionRunRequest = {
    ...previewRequest,
    authorizationReason: 'Test authorization reason',
    confirmAuthorization: true,
  };

  const run: RetentionRunResponse = {
    ...previewRequest,
    runId,
    action: 'Delete',
    status: 'Blocked',
    eligibleCount: null,
    processedCount: 0,
    heldCount: null,
    failedCount: 0,
    cutoffUtc: '2025-12-02T10:00:00Z',
    createdAtUtc: date,
    startedAtUtc: null,
    completedAtUtc: date,
    resultCode: 'retention_integration_pending',
  };

  const upsert: UpsertLegalHoldRequest = {
    scope: 'Candidate',
    reason: 'Test legal hold reason',
    rowVersion: null,
  };

  const release: ReleaseLegalHoldRequest = {
    reason: 'Test release reason',
    rowVersion,
  };

  const hold: LegalHoldResponse = {
    legalHoldId: holdId,
    subjectId,
    scope: 'Candidate',
    isActive: true,
    createdAtUtc: date,
    updatedAtUtc: null,
    releasedAtUtc: null,
    rowVersion,
  };

  let service: PrivacyApiService;
  let http: HttpTestingController;

  let profile: ReturnType<
    typeof signal<UserProfile | null>
  >;

  beforeEach(() => {
    profile = signal<UserProfile | null>(user);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { profile },
        },
      ],
    });

    service = TestBed.inject(PrivacyApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  function success<T>(data: T) {
    return {
      success: true,
      code: 'success',
      message: 'Privacy operation completed.',
      data,
    };
  }

  function allow(
    response: ProcessingPolicyResponse = policy,
  ): void {
    const request = http.expectOne({
      method: 'GET',
      url: `${base}/processing-policy`,
    });

    expect(request.request.body).toBeNull();

    request.flush(success(response));
  }

  function blocked(
    data: RetentionRunResponse = run,
  ): void {
    http.expectOne({
      method: 'POST',
      url: `${base}/retention-runs`,
    }).flush({
      success: false,
      code: 'retention_integration_pending',
      message: 'Retention execution is not yet enabled.',
      data,
    }, {
      status: 409,
      statusText: 'Conflict',
    });
  }

  it('creates the service', () => {
    expect(service).toBeTruthy();
  });

  it('loads the processing policy', () => {
    const next = vi.fn();

    service.getProcessingPolicy().subscribe(next);
    allow();

    expect(next).toHaveBeenCalledWith(policy);
  });

  it.each([
    'CEO',
    'Employee',
    'Candidate',
  ] as const)(
    'allows restricted policy reading for %s',
    role => {
      profile.set({ ...user, role });

      const next = vi.fn();

      service.getProcessingPolicy().subscribe(next);
      allow(restricted);

      expect(next).toHaveBeenCalledWith(restricted);
    },
  );

  it('allows restricted policy reading for ordinary HR', () => {
    const next = vi.fn();

    service.getProcessingPolicy().subscribe(next);
    allow(restricted);

    expect(next).toHaveBeenCalledWith(restricted);
  });

  it('accepts an unconfigured policy', () => {
    const next = vi.fn();

    const empty = {
      ...restricted,
      isConfigured: false,
      isRestricted: false,
      version: null,
    };

    service.getProcessingPolicy().subscribe(next);
    allow(empty);

    expect(next).toHaveBeenCalledWith(empty);
  });

  it.each([
    null,
    { ...user, isActive: false },
    { ...user, emailConfirmed: false },
  ])('blocks invalid sessions', actor => {
    profile.set(actor);

    const error = vi.fn();

    service.getProcessingPolicy().subscribe({ error });

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });

  it.each([
    'CEO',
    'Employee',
    'Candidate',
  ] as const)(
    'blocks governance operations for %s',
    role => {
      profile.set({ ...user, role });

      const error = vi.fn();

      service.updateProcessingPolicy(update)
        .subscribe({ error });

      service.previewRetention(previewRequest)
        .subscribe({ error });

      service.createRetentionRun(authorization)
        .subscribe({ error });

      service.getRetentionRun(runId)
        .subscribe({ error });

      service.upsertLegalHold(subjectId, upsert)
        .subscribe({ error });

      service.releaseLegalHold(subjectId, release)
        .subscribe({ error });

      expect(error).toHaveBeenCalledTimes(6);
      http.expectNone(() => true);
    },
  );

  it('blocks ordinary HR governance access', () => {
    const error = vi.fn();

    service.previewRetention(previewRequest)
      .subscribe({ error });

    allow(restricted);

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });

  it('rejects unrestricted policy for CEO', () => {
    profile.set({ ...user, role: 'CEO' });

    const error = vi.fn();

    service.getProcessingPolicy().subscribe({ error });
    allow(policy);

    expect(error).toHaveBeenCalled();
  });

  it('rejects unexpected enabled real processing', () => {
    const error = vi.fn();

    service.getProcessingPolicy().subscribe({ error });

    allow({
      ...policy,
      realDataProcessingEnabled: true,
    });

    expect(error).toHaveBeenCalled();
  });

  it.each([
    null,
    {},
    { success: false, data: policy },
    { ...success(policy), code: 'unexpected' },
    success(null),
    success([]),
  ])('rejects invalid response envelopes', response => {
    const error = vi.fn();

    service.getProcessingPolicy().subscribe({ error });

    http.expectOne(`${base}/processing-policy`)
      .flush(response);

    expect(error).toHaveBeenCalled();
  });

  it.each([null, 0, -1, 1.5])(
    'rejects invalid configured policy version %s',
    version => {
      const error = vi.fn();

      service.getProcessingPolicy().subscribe({ error });
      allow({ ...policy, version });

      expect(error).toHaveBeenCalled();
    },
  );

  it('rejects stale policy response after logout', () => {
    const next = vi.fn();
    const error = vi.fn();

    service.getProcessingPolicy()
      .subscribe({ next, error });

    profile.set(null);
    allow();

    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it('blocks operation after actor changes during permission check', () => {
    const error = vi.fn();

    service.previewRetention(previewRequest)
      .subscribe({ error });

    profile.set({
      ...user,
      userId: subjectId,
    });

    allow();

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });

  it('checks permission at subscription time', () => {
    const operation =
      service.previewRetention(previewRequest);

    profile.set(null);

    const error = vi.fn();

    operation.subscribe({ error });

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });

  it('updates a policy with its current version', () => {
    const next = vi.fn();

    service.updateProcessingPolicy(update)
      .subscribe(next);

    allow();

    const request = http.expectOne({
      method: 'PUT',
      url: `${base}/processing-policy`,
    });

    expect(request.request.body).toEqual(update);

    const updated = { ...policy, version: 2 };

    request.flush(success(updated));

    expect(next).toHaveBeenCalledWith(updated);
  });

  it('creates the first policy with expected version zero', () => {
    const next = vi.fn();

    service.updateProcessingPolicy({
      ...update,
      expectedVersion: 0,
    }).subscribe(next);

    allow({
      ...restricted,
      isConfigured: false,
      isRestricted: false,
      version: null,
    });

    const request = http.expectOne({
      method: 'PUT',
      url: `${base}/processing-policy`,
    });

    expect(request.request.body.expectedVersion).toBe(0);

    request.flush(success(policy));

    expect(next).toHaveBeenCalledWith(policy);
  });

  it('rejects outdated policy update before PUT', () => {
    const error = vi.fn();

    service.updateProcessingPolicy({
      ...update,
      expectedVersion: 0,
    }).subscribe({ error });

    allow();

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });

  it('rejects mismatched policy update response', () => {
    const error = vi.fn();

    service.updateProcessingPolicy(update)
      .subscribe({ error });

    allow();

    http.expectOne({
      method: 'PUT',
      url: `${base}/processing-policy`,
    }).flush(success(policy));

    expect(error).toHaveBeenCalled();
  });

  it('propagates backend version conflict', () => {
    const error = vi.fn();

    service.updateProcessingPolicy(update)
      .subscribe({ error });

    allow();

    http.expectOne({
      method: 'PUT',
      url: `${base}/processing-policy`,
    }).flush({
      success: false,
      code: 'version_conflict',
      data: null,
    }, {
      status: 409,
      statusText: 'Conflict',
    });

    expect(error.mock.calls[0][0].status).toBe(409);
  });

  it('previews retention using the requested parameters', () => {
    const next = vi.fn();

    service.previewRetention(previewRequest)
      .subscribe(next);

    allow();

    const request = http.expectOne({
      method: 'POST',
      url: `${base}/retention-preview`,
    });

    expect(request.request.body).toEqual(previewRequest);

    request.flush(success(preview));

    expect(next).toHaveBeenCalledWith(preview);
  });

  it.each([0, -1, 1001, 1.5])(
    'rejects invalid batch size %s',
    maxRecords => {
      const error = vi.fn();

      service.previewRetention({
        ...previewRequest,
        maxRecords,
      }).subscribe({ error });

      allow();

      expect(error).toHaveBeenCalled();
      http.expectNone(() => true);
    },
  );

  it('rejects outdated preview policy version', () => {
    const error = vi.fn();

    service.previewRetention({
      ...previewRequest,
      policyVersion: 2,
    }).subscribe({ error });

    allow();

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });

  it.each([
    { canExecute: true },
    { eligibleCount: 0 },
    { heldCount: 0 },
    { policyVersion: 2 },
    { dataCategory: 'Audit' },
    { maxRecords: 50 },
  ])('rejects inconsistent preview responses', change => {
    const error = vi.fn();

    service.previewRetention(previewRequest)
      .subscribe({ error });

    allow();

    http.expectOne({
      method: 'POST',
      url: `${base}/retention-preview`,
    }).flush(success({
      ...preview,
      ...change,
    }));

    expect(error).toHaveBeenCalled();
  });

  it('rejects preview response after session replacement', () => {
    const next = vi.fn();
    const error = vi.fn();

    service.previewRetention(previewRequest)
      .subscribe({ next, error });

    allow();

    profile.set({ ...user });

    http.expectOne({
      method: 'POST',
      url: `${base}/retention-preview`,
    }).flush(success(preview));

    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it('returns blocked evidence without claiming execution', () => {
    const next = vi.fn();

    service.createRetentionRun(authorization)
      .subscribe(next);

    allow();

    const request = http.expectOne({
      method: 'POST',
      url: `${base}/retention-runs`,
    });

    expect(request.request.body).toEqual(authorization);

    request.flush({
      success: false,
      code: 'retention_integration_pending',
      message: 'Retention execution is not yet enabled.',
      data: run,
    }, {
      status: 409,
      statusText: 'Conflict',
    });

    expect(next).toHaveBeenCalledWith({
      kind: 'blocked',
      code: 'retention_integration_pending',
      run,
    });
  });

  it.each([
    {
      dataCategory: 'Employment',
      resultCode: 'employment_termination_evidence_required',
    },
    {
      dataCategory: 'Audit',
      resultCode: 'audit_retention_mapping_required',
    },
  ] as const)(
    'handles category-specific blocked evidence',
    entry => {
      const next = vi.fn();

      service.createRetentionRun({
        ...authorization,
        dataCategory: entry.dataCategory,
      }).subscribe(next);

      allow();

      const evidence = {
        ...run,
        ...entry,
        action: 'Anonymise' as const,
      };

      blocked(evidence);

      expect(next).toHaveBeenCalledWith({
        kind: 'blocked',
        code: 'retention_integration_pending',
        run: evidence,
      });
    },
  );

  it('rejects missing explicit authorization', () => {
    const error = vi.fn();

    service.createRetentionRun({
      ...authorization,
      confirmAuthorization: false,
    } as unknown as CreateRetentionRunRequest)
      .subscribe({ error });

    allow();

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });

  it.each(['', '  ', 'ab', 'a'.repeat(1001)])(
    'rejects invalid authorization reason',
    authorizationReason => {
      const error = vi.fn();

      service.createRetentionRun({
        ...authorization,
        authorizationReason,
      }).subscribe({ error });

      allow();

      expect(error).toHaveBeenCalled();
      http.expectNone(() => true);
    },
  );

  it.each([
    { status: 'Completed' },
    { processedCount: 1 },
    { failedCount: 1 },
    { eligibleCount: 0 },
    { heldCount: 0 },
    { policyVersion: 2 },
    { maxRecords: 99 },
    { resultCode: 'unexpected' },
    { runId: 'invalid' },
  ])('rejects malformed blocked evidence', change => {
    const error = vi.fn();

    service.createRetentionRun(authorization)
      .subscribe({ error });

    allow();

    blocked({ ...run, ...change });

    expect(error).toHaveBeenCalled();
  });

  it('does not treat unrelated conflicts as blocked evidence', () => {
    const next = vi.fn();
    const error = vi.fn();

    service.createRetentionRun(authorization)
      .subscribe({ next, error });

    allow();

    http.expectOne({
      method: 'POST',
      url: `${base}/retention-runs`,
    }).flush({
      success: false,
      code: 'version_conflict',
      data: null,
    }, {
      status: 409,
      statusText: 'Conflict',
    });

    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it('rejects unexpected successful execution response', () => {
    const error = vi.fn();

    service.createRetentionRun(authorization)
      .subscribe({ error });

    allow();

    http.expectOne({
      method: 'POST',
      url: `${base}/retention-runs`,
    }).flush(success(run), {
      status: 202,
      statusText: 'Accepted',
    });

    expect(error).toHaveBeenCalled();
  });

  it('rejects blocked evidence after logout', () => {
    const next = vi.fn();
    const error = vi.fn();

    service.createRetentionRun(authorization)
      .subscribe({ next, error });

    allow();

    profile.set(null);
    blocked();

    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it('loads authorized retention run evidence', () => {
    const next = vi.fn();

    service.getRetentionRun(runId).subscribe(next);

    allow();

    http.expectOne({
      method: 'GET',
      url: `${base}/retention-runs/${runId}`,
    }).flush(success(run));

    expect(next).toHaveBeenCalledWith(run);
  });

  it('rejects mismatched retention run identifier', () => {
    const error = vi.fn();

    service.getRetentionRun(runId)
      .subscribe({ error });

    allow();

    http.expectOne({
      method: 'GET',
      url: `${base}/retention-runs/${runId}`,
    }).flush(success({
      ...run,
      runId: subjectId,
    }));

    expect(error).toHaveBeenCalled();
  });

  it.each([
    '',
    '../processing-policy',
    'invalid',
    '00000000-0000-0000-0000-000000000000',
  ])('rejects invalid run identifiers', id => {
    const error = vi.fn();

    service.getRetentionRun(id)
      .subscribe({ error });

    allow();

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });

  it('places a legal hold using PUT', () => {
    const next = vi.fn();

    service.upsertLegalHold(subjectId, upsert)
      .subscribe(next);

    allow();

    const request = http.expectOne({
      method: 'PUT',
      url: `${base}/legal-holds/${subjectId}`,
    });

    expect(request.request.body).toEqual(upsert);

    request.flush(success(hold));

    expect(next).toHaveBeenCalledWith(hold);
  });

  it('updates a legal hold with its RowVersion', () => {
    const next = vi.fn();

    service.upsertLegalHold(subjectId, {
      ...upsert,
      rowVersion,
    }).subscribe(next);

    allow();

    const request = http.expectOne({
      method: 'PUT',
      url: `${base}/legal-holds/${subjectId}`,
    });

    expect(request.request.body.rowVersion)
      .toBe(rowVersion);

    request.flush(success({
      ...hold,
      rowVersion: 'AAAAAAAAAAI=',
    }));

    expect(next).toHaveBeenCalled();
  });

  it('releases a legal hold using DELETE with a body', () => {
    const next = vi.fn();

    service.releaseLegalHold(subjectId, release)
      .subscribe(next);

    allow();

    const request = http.expectOne({
      method: 'DELETE',
      url: `${base}/legal-holds/${subjectId}`,
    });

    expect(request.request.body).toEqual(release);

    const released = {
      ...hold,
      isActive: false,
      releasedAtUtc: date,
      rowVersion: 'AAAAAAAAAAI=',
    };

    request.flush(success(released));

    expect(next).toHaveBeenCalledWith(released);
  });

  it.each([
    '',
    'invalid',
    'AAAAAAAAAAA',
    'AAAAAAAAAAB=',
    'AAAAAA==',
  ])('rejects invalid release RowVersion', version => {
    const error = vi.fn();

    service.releaseLegalHold(subjectId, {
      ...release,
      rowVersion: version,
    }).subscribe({ error });

    allow();

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });

  it('rejects invalid legal hold scope', () => {
    const error = vi.fn();

    service.upsertLegalHold(subjectId, {
      ...upsert,
      scope: 'Unknown',
    } as unknown as UpsertLegalHoldRequest)
      .subscribe({ error });

    allow();

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });

  it.each([
    { subjectId: runId },
    { legalHoldId: 'invalid' },
    { isActive: false },
    { scope: 'Audit' },
    { rowVersion: null },
    { rowVersion: 'invalid' },
  ])('rejects inconsistent legal hold response', change => {
    const error = vi.fn();

    service.upsertLegalHold(subjectId, upsert)
      .subscribe({ error });

    allow();

    http.expectOne({
      method: 'PUT',
      url: `${base}/legal-holds/${subjectId}`,
    }).flush(success({
      ...hold,
      ...change,
    }));

    expect(error).toHaveBeenCalled();
  });

  it('rejects release response that remains active', () => {
    const error = vi.fn();

    service.releaseLegalHold(subjectId, release)
      .subscribe({ error });

    allow();

    http.expectOne({
      method: 'DELETE',
      url: `${base}/legal-holds/${subjectId}`,
    }).flush(success(hold));

    expect(error).toHaveBeenCalled();
  });

  it('propagates backend legal hold permission denial', () => {
    const error = vi.fn();

    service.upsertLegalHold(subjectId, upsert)
      .subscribe({ error });

    allow();

    http.expectOne({
      method: 'PUT',
      url: `${base}/legal-holds/${subjectId}`,
    }).flush({
      success: false,
      code: 'forbidden',
      data: null,
    }, {
      status: 403,
      statusText: 'Forbidden',
    });

    expect(error.mock.calls[0][0].status).toBe(403);
  });

  it('does not cache governance permission between operations', () => {
    const next = vi.fn();
    const error = vi.fn();

    service.previewRetention(previewRequest)
      .subscribe(next);

    allow();

    http.expectOne({
      method: 'POST',
      url: `${base}/retention-preview`,
    }).flush(success(preview));

    expect(next).toHaveBeenCalled();

    service.previewRetention(previewRequest)
      .subscribe({ error });

    allow(restricted);

    expect(error).toHaveBeenCalled();
    http.expectNone(() => true);
  });
});
