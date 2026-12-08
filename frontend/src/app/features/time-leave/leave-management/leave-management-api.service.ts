import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

import { API_BASE_URL } from '../../../core/config/api.config';

import type {
  LeavePreviewRequest,
  CreateLeaveRequest,
  LeaveRequestQuery,
  LeaveDecisionRequest,
  PendingLeaveCancellationRequest,
  CreateLeaveCancellationRequest,
  LeavePreview,
  LeaveRequestPage,
  LeaveRequestDetail,
  LeaveApprovalImpact,
  LeaveCancellationDetail,
} from './leave-management.models';

@Injectable({ providedIn: 'root' })
export class LeaveManagementApiService {
  private readonly http = inject(HttpClient);

  private readonly requests =
    `${API_BASE_URL}/leave-requests`;

  private readonly cancellations =
    `${API_BASE_URL}/leave-cancellations`;

  private requestPath(id: string): string {
    return `${this.requests}/${encodeURIComponent(id)}`;
  }

  private cancellationPath(id: string): string {
    return `${this.cancellations}/${encodeURIComponent(id)}`;
  }

  // API-126
  preview(request: LeavePreviewRequest) {
    return this.http.post<LeavePreview>(
      `${this.requests}/preview`,
      request,
    );
  }

  // API-127
  getRequests(query: LeaveRequestQuery = {}) {
    let params = new HttpParams();

    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    }

    return this.http.get<LeaveRequestPage>(
      this.requests,
      { params },
    );
  }

  // API-128
  createRequest(request: CreateLeaveRequest) {
    return this.http.post<LeaveRequestDetail>(
      this.requests,
      request,
    );
  }

  // API-129
  getRequest(id: string) {
    return this.http.get<LeaveRequestDetail>(
      this.requestPath(id),
    );
  }

  // API-130
  getApprovalImpact(id: string) {
    return this.http.get<LeaveApprovalImpact>(
      `${this.requestPath(id)}/impact-preview`,
    );
  }

  // API-131
  decideRequest(id: string, request: LeaveDecisionRequest) {
    return this.http.post<LeaveRequestDetail>(
      `${this.requestPath(id)}/decisions`, request, {
      headers: {
        'Idempotency-Key': request.idempotencyKey,
      },
    });
  }

  // API-132
  withdrawRequest(
    id: string,
    request: PendingLeaveCancellationRequest,
  ) {
    return this.http.post<LeaveRequestDetail>(
      `${this.requestPath(id)}/pending-cancellation`,
      request,
    );
  }

  // API-133
  createCancellation(
    id: string,
    request: CreateLeaveCancellationRequest,
  ) {
    return this.http.post<LeaveCancellationDetail>(
      `${this.requestPath(id)}/cancellation-requests`,
      request,
    );
  }

  // API-134
  getCancellation(id: string) {
    return this.http.get<LeaveCancellationDetail>(
      this.cancellationPath(id),
    );
  }

  // API-135
  decideCancellation(
    id: string,
    request: LeaveDecisionRequest,
  ) {
    return this.http.post<LeaveCancellationDetail>(
      `${this.cancellationPath(id)}/decisions`, request, {
      headers: {
        'Idempotency-Key': request.idempotencyKey,
      },
    });
  }
}
