import {
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';

import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';

import {
  AttendanceIdentityService,
} from '../attendance/attendance-identity.service';

import type {
  AttendanceEmployeeIdentity,
} from '../attendance/attendance-identity.models';

import {
  businessDateInColombo,
} from '../attendance/attendance.models';

import {
  LeaveConfigurationApiService,
} from '../leave-configuration/leave-configuration-api.service';

import type {
  LeaveType,
  LeaveBalanceItem,
} from '../leave-configuration/leave-configuration.models';

import {
  LeaveManagementApiService,
} from './leave-management-api.service';

import type {
  LeavePreviewRequest,
  LeavePreview,
  LeaveStatus,
  LeaveRequestSummary,
  LeaveRequestDetail,
  LeaveCancellationDetail,
} from './leave-management.models';

import {
  validLeaveDates,
  validLeaveReason,
  previewMatches,
  canWithdrawLeave,
  canRequestLeaveCancellation,
} from './leave-management.validation';

@Component({
  selector: 'app-own-leave',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './own-leave.html',
  styleUrl: './own-leave.scss',
})
export class OwnLeave {
  private readonly auth = inject(AuthService);
  private readonly identity = inject(AttendanceIdentityService);
  private readonly config = inject(LeaveConfigurationApiService);
  private readonly api = inject(LeaveManagementApiService);

  readonly role = computed(() => {
    const profile = this.auth.profile();

    return profile?.isActive && profile.emailConfirmed
      ? profile.role
      : '';
  });

  readonly authorized = computed(() =>
    this.role() === 'Employee' || this.role() === 'HRManager'
  );

  readonly actor = signal('');
  readonly employee = signal<AttendanceEmployeeIdentity | null>(null);

  readonly leaveTypes = signal<LeaveType[]>([]);
  readonly balances = signal<LeaveBalanceItem[]>([]);
  readonly balanceYear = signal(0);
  readonly balanceError = signal('');

  readonly rows = signal<LeaveRequestSummary[]>([]);
  readonly detail = signal<LeaveRequestDetail | null>(null);
  readonly cancellation = signal<LeaveCancellationDetail | null>(null);

  readonly preview = signal<LeavePreview | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  readonly page = signal(1);
  readonly total = signal(0);
  readonly pageSize = 20;

  readonly today = signal(businessDateInColombo());

  readonly draft = signal<LeavePreviewRequest>({
    leaveTypeId: '',
    startDate: this.today(),
    endDate: this.today(),
  });

  readonly reason = signal('');
  readonly status = signal<LeaveStatus | ''>('');

  readonly action = signal<'withdraw' | 'cancel' | null>(null);
  readonly cancellationReason = signal('');

  readonly busy = computed(() =>
    this.loading() || this.saving()
  );

  readonly currentSession = computed(() =>
    this.authorized()
    && !!this.actor()
    && this.auth.profile()?.userId === this.actor()
  );

  readonly canSubmit = computed(() => {
    const employee = this.employee();
    const preview = this.preview();

    return this.currentSession()
      && !!employee
      && !!preview
      && validLeaveDates(
        this.draft(),
        employee.joiningDate,
        this.today(),
      )
      && validLeaveReason(this.reason())
      && previewMatches(
        preview,
        this.draft(),
        employee.id,
      );
  });

  readonly withdrawAllowed = computed(() => {
    const request = this.detail()?.request;

    return this.currentSession()
      && !!request
      && canWithdrawLeave(
        this.role(),
        'Own',
        request,
        this.employee()?.id ?? null,
      );
  });

  readonly cancellationAllowed = computed(() => {
    const request = this.detail()?.request;

    return this.currentSession()
      && !!request
      && canRequestLeaveCancellation(
        this.role(),
        'Own',
        request,
        this.employee()?.id ?? null,
        this.today(),
      );
  });

  constructor() {
    void this.initialize();
  }

  private current(userId: string): boolean {
    return this.currentSession() && this.actor() === userId;
  }

  private message(error: unknown): string {
    const response = error as {
      status?: number;
      error?: { message?: string };
    };

    if (response?.status === 409) {
      return 'The record has changed. Refresh before trying again.';
    }

    return typeof response?.error?.message === 'string'
      ? response.error.message
      : 'The operation could not be completed. Please try again.';
  }

  async initialize(): Promise<void> {
    if (this.busy()) return;

    const userId = this.auth.profile()?.userId;

    if (!userId || !this.authorized()) return;

    this.actor.set(userId);
    this.loading.set(true);
    this.error.set('');
    this.notice.set('');
    this.employee.set(null);
    this.leaveTypes.set([]);
    this.rows.set([]);
    this.balances.set([]);
    this.balanceYear.set(0);
    this.preview.set(null);
    this.detail.set(null);
    this.cancellation.set(null);
    this.action.set(null);
    this.reason.set('');
    this.cancellationReason.set('');
    this.today.set(businessDateInColombo());

    this.draft.set({
      leaveTypeId: '',
      startDate: this.today(),
      endDate: this.today(),
    });

    try {
      const employee = await this.identity.resolve(userId);

      if (!this.current(userId)) return;

      if (!employee || !employee.isActive) {
        this.error.set(
          'An active linked employee record is required.',
        );
        return;
      }

      this.employee.set(employee);

      const types = await firstValueFrom(
        this.config.getLeaveTypes(false),
      );

      if (!this.current(userId)) return;

      this.leaveTypes.set(
        types.filter(type => type.isActive),
      );

      await this.fetchRows(userId, 1);
      await this.fetchBalances(userId);

    } catch (error) {
      if (this.current(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.loading.set(false);
    }
  }

  private async fetchRows(
    userId: string,
    page: number,
  ): Promise<void> {
    const employee = this.employee();

    if (!employee || !this.current(userId)) return;

    this.rows.set([]);
    this.total.set(0);

    const result = await firstValueFrom(
      this.api.getRequests({
        scope: 'Own',
        employeeId: employee.id,
        status: this.status() || undefined,
        page,
        pageSize: this.pageSize,
      }),
    );

    if (!this.current(userId)) return;

    if (
      !Array.isArray(result.items)
      || result.page !== page
      || result.pageSize !== this.pageSize
      || !Number.isInteger(result.totalCount)
      || result.totalCount < 0
      || result.items.some(row =>
        row.employeeId !== employee.id
      )
    ) {
      throw new Error('Unexpected leave response');
    }

    this.rows.set(result.items);
    this.total.set(result.totalCount);
    this.page.set(result.page);
  }

  private async fetchBalances(
    userId: string,
  ): Promise<void> {
    const employee = this.employee();

    if (!employee || !this.current(userId)) return;

    this.balances.set([]);
    this.balanceYear.set(0);
    this.balanceError.set('');

    const year = Number(
      this.draft().startDate.slice(0, 4),
    );

    if (!Number.isInteger(year) || year < 1 || year > 9999) {
      return;
    }

    try {
      const result = await firstValueFrom(
        this.config.getBalances(employee.id, { year }),
      );

      if (!this.current(userId)) return;

      if (
        result.employeeId !== employee.id
        || result.leaveYear !== year
        || !Array.isArray(result.balances)
      ) {
        throw new Error('Unexpected balance response');
      }

      this.balances.set(result.balances);
      this.balanceYear.set(year);

    } catch (error) {
      if (this.current(userId)) {
        this.balanceError.set(this.message(error));
      }
    }
  }

  async load(page = 1): Promise<void> {
    if (this.busy() || !this.currentSession()) return;

    this.loading.set(true);
    this.error.set('');
    this.detail.set(null);
    this.cancellation.set(null);
    this.action.set(null);

    try {
      await this.fetchRows(this.actor(), page);
    } catch (error) {
      if (this.currentSession()) {
        this.error.set(this.message(error));
      }
    } finally {
      this.loading.set(false);
    }
  }

  async refreshBalances(): Promise<void> {
    if (this.busy() || !this.currentSession()) return;

    this.loading.set(true);

    try {
      await this.fetchBalances(this.actor());
    } finally {
      this.loading.set(false);
    }
  }

  updateDraft(
    key: keyof LeavePreviewRequest,
    value: string,
  ): void {
    this.draft.update(draft => ({
      ...draft,
      [key]: value,
    }));

    this.preview.set(null);
    this.notice.set('');
    this.error.set('');

    if (key === 'startDate') {
      this.balances.set([]);
      this.balanceYear.set(0);
      this.balanceError.set('');
    }
  }

  async calculate(): Promise<void> {
    if (this.busy() || !this.currentSession()) return;

    const employee = this.employee();
    const draft = { ...this.draft() };
    const userId = this.actor();

    this.today.set(businessDateInColombo());
    this.preview.set(null);
    this.error.set('');
    this.notice.set('');

    if (
      !employee
      || !validLeaveDates(
        draft,
        employee.joiningDate,
        this.today(),
      )
      || !this.leaveTypes().some(type =>
        type.id === draft.leaveTypeId && type.isActive
      )
    ) {
      this.error.set(
        'Select an active leave type and valid dates within one year.',
      );
      return;
    }

    this.loading.set(true);

    try {
      const result = await firstValueFrom(
        this.api.preview(draft),
      );

      if (!this.current(userId)) return;

      if (
        result.employeeId !== employee.id
        || result.leaveTypeId !== draft.leaveTypeId
        || result.startDate !== draft.startDate
        || result.endDate !== draft.endDate
        || !Array.isArray(result.issues)
        || !Array.isArray(result.days)
        || typeof result.isEligible !== 'boolean'
      ) {
        throw new Error('Unexpected preview response');
      }

      if (JSON.stringify(draft) === JSON.stringify(this.draft())) {
        this.preview.set(result);
      }

      await this.fetchBalances(userId);

    } catch (error) {
      if (this.current(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.loading.set(false);
    }
  }

  async submit(): Promise<void> {
    this.today.set(businessDateInColombo());

    if (this.busy() || !this.canSubmit()) return;

    const userId = this.actor();
    const employee = this.employee()!;
    const draft = { ...this.draft() };

    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.preview.set(null);

    try {
      const result = await firstValueFrom(
        this.api.createRequest({
          ...draft,
          reason: this.reason().trim() || null,
        }),
      );

      if (!this.current(userId)) return;

      if (
        result.request.employeeId !== employee.id
        || result.request.status !== 'Pending'
        || result.request.leaveTypeId !== draft.leaveTypeId
        || result.request.startDate !== draft.startDate
        || result.request.endDate !== draft.endDate
      ) {
        throw new Error('Unexpected submission response');
      }

      this.reason.set('');
      this.status.set('');
      this.detail.set(result);
      this.cancellation.set(null);

      this.notice.set(
        'Leave request submitted. Awaiting independent approval.',
      );

      await this.fetchRows(userId, 1);
      await this.fetchBalances(userId);

    } catch (error) {
      if (this.current(userId)) {
        this.error.set(
          `${this.message(error)} Check your request history before submitting again.`,
        );
      }
    } finally {
      this.saving.set(false);
    }
  }

  async openDetail(id: string): Promise<void> {
    if (this.busy() || !this.currentSession()) return;

    const userId = this.actor();

    this.loading.set(true);
    this.error.set('');
    this.detail.set(null);
    this.cancellation.set(null);
    this.action.set(null);

    try {
      const result = await firstValueFrom(
        this.api.getRequest(id),
      );

      if (!this.current(userId)) return;

      if (
        result.request.id !== id
        || result.request.employeeId !== this.employee()?.id
      ) {
        throw new Error('Unexpected request details');
      }

      this.detail.set(result);

    } catch (error) {
      if (this.current(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.loading.set(false);
    }
  }

  async openCancellation(id: string): Promise<void> {
    const request = this.detail()?.request;

    if (
      this.busy()
      || !this.currentSession()
      || !request
    ) return;

    const userId = this.actor();

    this.loading.set(true);
    this.error.set('');
    this.cancellation.set(null);

    try {
      const result = await firstValueFrom(
        this.api.getCancellation(id),
      );

      if (!this.current(userId)) return;

      if (
        result.cancellation.id !== id
        || result.cancellation.leaveRequestId !== request.id
        || result.leaveRequest.id !== request.id
        || result.leaveRequest.employeeId !== this.employee()?.id
      ) {
        throw new Error('Unexpected cancellation details');
      }

      this.cancellation.set(result);

    } catch (error) {
      if (this.current(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.loading.set(false);
    }
  }

  chooseAction(action: 'withdraw' | 'cancel'): void {
    this.today.set(businessDateInColombo());

    if (this.busy()) return;

    if (
      (action === 'withdraw' && !this.withdrawAllowed())
      || (action === 'cancel' && !this.cancellationAllowed())
    ) return;

    this.cancellationReason.set('');
    this.action.set(action);
  }

  async confirmAction(): Promise<void> {
    this.today.set(businessDateInColombo());

    const request = this.detail()?.request;
    const action = this.action();
    const userId = this.actor();

    if (this.busy() || !request || !action) return;

    if (
      (action === 'withdraw' && !this.withdrawAllowed())
      || (action === 'cancel' && !this.cancellationAllowed())
    ) return;

    if (
      action === 'cancel'
      && !validLeaveReason(this.cancellationReason(), true)
    ) {
      this.error.set('A cancellation reason is required.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.action.set(null);

    try {
      if (action === 'withdraw') {
        const result = await firstValueFrom(
          this.api.withdrawRequest(request.id, {
            rowVersion: request.rowVersion,
          }),
        );

        if (!this.current(userId)) return;

        if (
          result.request.id !== request.id
          || result.request.employeeId !== this.employee()?.id
          || result.request.status !== 'Cancelled'
        ) {
          throw new Error('Unexpected withdrawal response');
        }

        this.detail.set(result);
        this.cancellation.set(null);
        this.notice.set('Pending leave request withdrawn.');

      } else {
        const result = await firstValueFrom(
          this.api.createCancellation(request.id, {
            reason: this.cancellationReason().trim(),
            rowVersion: request.rowVersion,
          }),
        );

        if (!this.current(userId)) return;

        if (
          result.cancellation.leaveRequestId !== request.id
          || result.leaveRequest.id !== request.id
          || result.leaveRequest.employeeId !== this.employee()?.id
          || result.cancellation.status !== 'Pending'
        ) {
          throw new Error('Unexpected cancellation response');
        }

        this.cancellation.set(result);
        this.detail.set(null);

        this.notice.set(
          'Cancellation requested. Leave remains approved until a decision is made.',
        );
      }

      this.cancellationReason.set('');
      await this.fetchRows(userId, 1);
      await this.fetchBalances(userId);

    } catch (error) {
      if (this.current(userId)) {
        this.detail.set(null);
        this.cancellation.set(null);
        this.error.set(
          `${this.message(error)} Refresh request history to confirm the current status.`,
        );
      }
    } finally {
      this.saving.set(false);
    }
  }
}
