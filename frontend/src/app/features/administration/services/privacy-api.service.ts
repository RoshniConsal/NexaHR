import {
  HttpClient,
  HttpErrorResponse,
} from '@angular/common/http';

import {
  inject,
  Injectable,
} from '@angular/core';

import {
  catchError,
  defer,
  map,
  Observable,
  of,
  switchMap,
  throwError,
} from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';

import type {
  UserProfile,
} from '../../../core/auth/auth.models';

import {
  API_BASE_URL,
} from '../../../core/config/api.config';

import type {
  PrivacyOperationResponse,
  ProcessingPolicyResponse,
  UpdateProcessingPolicyRequest,
  RetentionPreviewRequest,
  RetentionPreviewResponse,
  CreateRetentionRunRequest,
  RetentionRunResponse,
  RetentionAuthorizationResult,
  UpsertLegalHoldRequest,
  ReleaseLegalHoldRequest,
  LegalHoldResponse,
} from '../models/privacy.models';

@Injectable({ providedIn: 'root' })
export class PrivacyApiService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly baseUrl =
    `${API_BASE_URL}/privacy`;

  // API-154
  getProcessingPolicy():
    Observable<ProcessingPolicyResponse> {
    return defer(() => {
      const actor = this.requireActor();

      return this.readPolicy(actor);
    });
  }

  // API-155
  updateProcessingPolicy(
    request: UpdateProcessingPolicyRequest,
  ): Observable<ProcessingPolicyResponse> {
    return this.withGovernance((actor, policy) => {
      const version = policy.isConfigured
        ? policy.version
        : 0;

      if (
        !Number.isInteger(request.expectedVersion) ||
        request.expectedVersion !== version
      ) {
        throw new Error(
          'Reload the latest processing policy.',
        );
      }

      return this.http.put<
        PrivacyOperationResponse<ProcessingPolicyResponse>
      >(
        `${this.baseUrl}/processing-policy`,
        request,
      ).pipe(
        map(response => {
          const data = this.unwrap(response, actor);

          if (
            data.isRestricted !== false ||
            data.isConfigured !== true ||
            data.realDataProcessingEnabled !== false ||
            data.version !== request.expectedVersion + 1
          ) {
            throw new Error(
              'Policy response could not be verified.',
            );
          }

          return data;
        }),
      );
    });
  }

  // API-156
  previewRetention(
    request: RetentionPreviewRequest,
  ): Observable<RetentionPreviewResponse> {
    return this.withGovernance((actor, policy) => {
      this.validateRetentionRequest(request, policy);

      return this.http.post<
        PrivacyOperationResponse<RetentionPreviewResponse>
      >(
        `${this.baseUrl}/retention-preview`,
        request,
      ).pipe(
        map(response => {
          const data = this.unwrap(response, actor);

          if (
            data.policyVersion !== request.policyVersion ||
            data.dataCategory !== request.dataCategory ||
            data.maxRecords !== request.maxRecords ||
            data.canExecute !== false ||
            data.eligibleCount !== null ||
            data.heldCount !== null
          ) {
            throw new Error(
              'Retention preview could not be verified.',
            );
          }

          return data;
        }),
      );
    });
  }

  // API-157
  createRetentionRun(
    request: CreateRetentionRunRequest,
  ): Observable<RetentionAuthorizationResult> {
    return this.withGovernance((actor, policy) => {
      this.validateRetentionRequest(request, policy);

      if (
        request.confirmAuthorization !== true ||
        !this.isValidReason(request.authorizationReason)
      ) {
        throw new Error(
          'Explicit authorization and a valid reason are required.',
        );
      }

      return this.http.post<
        PrivacyOperationResponse<RetentionRunResponse>
      >(
        `${this.baseUrl}/retention-runs`,
        request,
      ).pipe(
        map((): RetentionAuthorizationResult => {
          // Current backend cannot accept executable runs.
          // Fail closed if the contract changes.
          throw new Error(
            'Unexpected retention execution response.',
          );
        }),
        catchError((error: unknown) => {
          this.assertCurrentActor(actor);

          if (
            !(error instanceof HttpErrorResponse) ||
            error.status !== 409
          ) {
            return throwError(() => error);
          }

          const response = error.error as
            PrivacyOperationResponse<RetentionRunResponse>
            | null;

          if (
            !response ||
            response.success !== false ||
            response.code !== 'retention_integration_pending' ||
            !response.data
          ) {
            return throwError(() => error);
          }

          const run = response.data;

          this.validateBlockedRun(run);

          if (
            run.policyVersion !== request.policyVersion ||
            run.dataCategory !== request.dataCategory ||
            run.maxRecords !== request.maxRecords
          ) {
            throw new Error(
              'Blocked retention evidence does not match the request.',
            );
          }

          const result: RetentionAuthorizationResult = {
            kind: 'blocked',
            code: 'retention_integration_pending',
            run,
          };

          return of(result);
        }),
      );
    });
  }

  // API-158
  getRetentionRun(
    runId: string,
  ): Observable<RetentionRunResponse> {
    return this.withGovernance(actor => {
      this.requireGuid(runId);

      return this.http.get<
        PrivacyOperationResponse<RetentionRunResponse>
      >(
        `${this.baseUrl}/retention-runs/${encodeURIComponent(runId)}`,
      ).pipe(
        map(response => {
          const data = this.unwrap(response, actor);

          this.validateBlockedRun(data);

          if (
            data.runId.toLowerCase() !==
            runId.toLowerCase()
          ) {
            throw new Error(
              'Retention run identifier does not match.',
            );
          }

          return data;
        }),
      );
    });
  }

  // API-159
  upsertLegalHold(
    subjectId: string,
    request: UpsertLegalHoldRequest,
  ): Observable<LegalHoldResponse> {
    return this.withGovernance(actor => {
      this.requireGuid(subjectId);

      if (
        !['All', 'Candidate', 'Employment', 'Audit']
          .includes(request.scope) ||
        !this.isValidReason(request.reason) ||
        (
          request.rowVersion !== null &&
          !this.isRowVersion(request.rowVersion)
        )
      ) {
        throw new Error(
          'Invalid legal hold request.',
        );
      }

      return this.http.put<
        PrivacyOperationResponse<LegalHoldResponse>
      >(
        `${this.baseUrl}/legal-holds/${encodeURIComponent(subjectId)}`,
        request,
      ).pipe(
        map(response => {
          const data = this.unwrap(response, actor);

          this.validateLegalHold(data, subjectId, true);

          if (data.scope !== request.scope) {
            throw new Error(
              'Legal hold scope does not match.',
            );
          }

          return data;
        }),
      );
    });
  }

  // API-160
  releaseLegalHold(
    subjectId: string,
    request: ReleaseLegalHoldRequest,
  ): Observable<LegalHoldResponse> {
    return this.withGovernance(actor => {
      this.requireGuid(subjectId);

      if (
        !this.isValidReason(request.reason) ||
        !this.isRowVersion(request.rowVersion)
      ) {
        throw new Error(
          'A valid reason and RowVersion are required.',
        );
      }

      return this.http.delete<
        PrivacyOperationResponse<LegalHoldResponse>
      >(
        `${this.baseUrl}/legal-holds/${encodeURIComponent(subjectId)}`,
        { body: request },
      ).pipe(
        map(response => {
          const data = this.unwrap(response, actor);

          this.validateLegalHold(data, subjectId, false);

          return data;
        }),
      );
    });
  }

  private readPolicy(
    actor: UserProfile,
  ): Observable<ProcessingPolicyResponse> {
    return this.http.get<
      PrivacyOperationResponse<ProcessingPolicyResponse>
    >(
      `${this.baseUrl}/processing-policy`,
    ).pipe(
      map(response => {
        const policy = this.unwrap(response, actor);

        if (
          typeof policy.isConfigured !== 'boolean' ||
          typeof policy.isRestricted !== 'boolean' ||
          policy.realDataProcessingEnabled !== false ||
          (
            actor.role !== 'HRManager' &&
            policy.isRestricted !== true
          ) ||
          (
            policy.isConfigured &&
            (
              !Number.isSafeInteger(policy.version) ||
              (policy.version ?? 0) < 1
            )
          ) ||
          (
            !policy.isConfigured &&
            policy.version !== null
          )
        ) {
          throw new Error(
            'Privacy policy response could not be verified.',
          );
        }

        return policy;
      }),
    );
  }

  private withGovernance<T>(
    operation: (
      actor: UserProfile,
      policy: ProcessingPolicyResponse,
    ) => Observable<T>,
  ): Observable<T> {
    return defer(() => {
      const actor = this.requireActor();

      if (actor.role !== 'HRManager') {
        throw new Error(
          'Privacy governance permission is required.',
        );
      }

      return this.readPolicy(actor).pipe(
        switchMap(policy => {
          this.assertCurrentActor(actor);

          if (policy.isRestricted !== false) {
            throw new Error(
              'Privacy governance permission is required.',
            );
          }

          return operation(actor, policy);
        }),
      );
    });
  }

  private requireActor(): UserProfile {
    const actor = this.auth.profile();

    if (
      !actor ||
      !actor.isActive ||
      !actor.emailConfirmed ||
      !['CEO', 'HRManager', 'Employee', 'Candidate']
        .includes(actor.role)
    ) {
      throw new Error(
        'Privacy access is unavailable.',
      );
    }

    return actor;
  }

  private assertCurrentActor(
    actor: UserProfile,
  ): void {
    if (this.requireActor() !== actor) {
      throw new Error(
        'The authenticated session has changed.',
      );
    }
  }

  private unwrap<T extends object>(
    response: PrivacyOperationResponse<T>,
    actor: UserProfile,
  ): T {
    this.assertCurrentActor(actor);

    if (
      !response ||
      response.success !== true ||
      response.code !== 'success' ||
      typeof response.message !== 'string' ||
      !response.data ||
      typeof response.data !== 'object' ||
      Array.isArray(response.data)
    ) {
      throw new Error(
        'Privacy response could not be verified.',
      );
    }

    return response.data;
  }

  private validateRetentionRequest(
    request: RetentionPreviewRequest,
    policy: ProcessingPolicyResponse,
  ): void {
    if (
      !policy.isConfigured ||
      !Number.isInteger(request.policyVersion) ||
      request.policyVersion < 1 ||
      request.policyVersion !== policy.version ||
      !['Candidate', 'Employment', 'Audit']
        .includes(request.dataCategory) ||
      !Number.isInteger(request.maxRecords) ||
      request.maxRecords < 1 ||
      request.maxRecords > 1000
    ) {
      throw new Error(
        'Invalid retention request or outdated policy.',
      );
    }
  }

  private validateBlockedRun(
    run: RetentionRunResponse,
  ): void {
    this.requireGuid(run.runId);

    const resultCodes = {
      Candidate: 'retention_integration_pending',
      Employment: 'employment_termination_evidence_required',
      Audit: 'audit_retention_mapping_required',
    };

    if (
      run.status !== 'Blocked' ||
      !['Candidate', 'Employment', 'Audit']
        .includes(run.dataCategory) ||
      !['Delete', 'Anonymise'].includes(run.action) ||
      !Number.isInteger(run.policyVersion) ||
      run.policyVersion < 1 ||
      !Number.isInteger(run.maxRecords) ||
      run.maxRecords < 1 ||
      run.maxRecords > 1000 ||
      run.processedCount !== 0 ||
      run.failedCount !== 0 ||
      run.eligibleCount !== null ||
      run.heldCount !== null ||
      run.resultCode !== resultCodes[run.dataCategory]
    ) {
      throw new Error(
        'Retention run evidence could not be verified.',
      );
    }
  }

  private validateLegalHold(
    hold: LegalHoldResponse,
    subjectId: string,
    expectedActive: boolean,
  ): void {
    this.requireGuid(hold.legalHoldId);
    this.requireGuid(hold.subjectId);

    if (
      hold.subjectId.toLowerCase() !==
        subjectId.toLowerCase() ||
      hold.isActive !== expectedActive ||
      !['All', 'Candidate', 'Employment', 'Audit']
        .includes(hold.scope) ||
      !this.isRowVersion(hold.rowVersion)
    ) {
      throw new Error(
        'Legal hold response could not be verified.',
      );
    }
  }

  private requireGuid(value: string): void {
    if (
      typeof value !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        .test(value) ||
      value === '00000000-0000-0000-0000-000000000000'
    ) {
      throw new Error('Invalid identifier.');
    }
  }

  private isValidReason(value: string): boolean {
    return typeof value === 'string' &&
      value.trim().length >= 3 &&
      value.length <= 1000;
  }

  private isRowVersion(value: unknown): boolean {
    if (
      typeof value !== 'string' ||
      !/^[A-Za-z0-9+/]{11}=$/.test(value)
    ) {
      return false;
    }

    try {
      const decoded = atob(value);

      return decoded.length === 8 &&
        btoa(decoded) === value;
    } catch {
      return false;
    }
  }
}
