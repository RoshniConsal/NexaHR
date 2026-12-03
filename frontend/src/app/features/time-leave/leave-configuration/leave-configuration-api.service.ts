import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

import { API_BASE_URL } from '../../../core/config/api.config';

import type {
  LeaveType,
  CreateLeaveTypeRequest,
  UpdateLeaveTypeRequest,
  ArchiveLeaveTypeRequest,
  LeaveTypeChange,
  LeaveEntitlement,
  LeaveEntitlementQuery,
  LeaveBalanceQuery,
  LeaveLedgerQuery,
  EmployeeLeaveBalances,
  LeaveLedgerPage,
  SetLeaveEntitlementRequest,
  AdjustLeaveEntitlementRequest,
  LeaveEntitlementChange,
} from './leave-configuration.models';

@Injectable({ providedIn: 'root' })
export class LeaveConfigurationApiService {
  private readonly http = inject(HttpClient);
  private readonly base = API_BASE_URL;

  private params(query: object): HttpParams {
    let params = new HttpParams();

    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined
          && value !== null
          && value !== '') {
        params = params.set(key, String(value));
      }
    }

    return params;
  }

  private employeePath(employeeId: string): string {
    return `${this.base}/employees/${encodeURIComponent(employeeId)}`;
  }

  private entitlementPath(
    employeeId: string,
    year: number,
    leaveTypeId: string,
  ): string {
    return `${this.employeePath(employeeId)}/leave-entitlements/${year}/${encodeURIComponent(leaveTypeId)}`;
  }

  // API-035
  getLeaveTypes(
    includeArchived = false,
    approvalRequestId?: string,
  ) {
    return this.http.get<LeaveType[]>(
      `${this.base}/leave-types`,
      {
        params: this.params({
          includeArchived,
          approvalRequestId,
        }),
      },
    );
  }

  // API-036
  createLeaveType(request: CreateLeaveTypeRequest) {
    return this.http.post<LeaveTypeChange>(
      `${this.base}/leave-types`,
      request,
    );
  }

  // API-037
  updateLeaveType(
    leaveTypeId: string,
    request: UpdateLeaveTypeRequest,
  ) {
    return this.http.patch<LeaveTypeChange>(
      `${this.base}/leave-types/${encodeURIComponent(leaveTypeId)}`,
      request,
    );
  }

  // API-038
  archiveLeaveType(
    leaveTypeId: string,
    request: ArchiveLeaveTypeRequest,
  ) {
    return this.http.post<LeaveTypeChange>(
      `${this.base}/leave-types/${encodeURIComponent(leaveTypeId)}/archive`,
      request,
    );
  }

  // API-039
  getEntitlements(query: LeaveEntitlementQuery = {}) {
    return this.http.get<LeaveEntitlement[]>(
      `${this.base}/leave-entitlements`,
      { params: this.params(query) },
    );
  }

  // API-040
  setOpeningAllowance(
    employeeId: string,
    year: number,
    leaveTypeId: string,
    request: SetLeaveEntitlementRequest,
  ) {
    return this.http.put<LeaveEntitlementChange>(
      this.entitlementPath(employeeId, year, leaveTypeId),
      request,
    );
  }

  // API-041
  adjustBalance(
    employeeId: string,
    year: number,
    leaveTypeId: string,
    request: AdjustLeaveEntitlementRequest,
  ) {
    return this.http.post<LeaveEntitlementChange>(
      `${this.entitlementPath(employeeId, year, leaveTypeId)}/adjustments`,
      request,
    );
  }

  // API-042
  getBalances(
    employeeId: string,
    query: LeaveBalanceQuery = {},
  ) {
    return this.http.get<EmployeeLeaveBalances>(
      `${this.employeePath(employeeId)}/leave-balances`,
      { params: this.params(query) },
    );
  }

  // API-043
  getLedger(
    employeeId: string,
    query: LeaveLedgerQuery = {},
  ) {
    return this.http.get<LeaveLedgerPage>(
      `${this.employeePath(employeeId)}/leave-ledger`,
      { params: this.params(query) },
    );
  }
}
