import {
  Component,
  computed,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';

import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import {
  AuthService,
} from '../../../core/auth/auth.service';

import {
  AttendanceApiService,
} from '../attendance/attendance-api.service';

import {
  AttendanceIdentityService,
} from '../attendance/attendance-identity.service';

import type {
  AttendanceEmployeeIdentity,
} from '../attendance/attendance-identity.models';

import {
  ATTENDANCE_LOCATIONS,
  businessDateInColombo,
} from '../attendance/attendance.models';

import type {
  AttendanceSessionResponse,
} from '../attendance/attendance.models';

import {
  AttendanceCorrectionApiService,
} from './attendance-correction-api.service';

import {
  allowedCorrectionScopes,
  canSubmitCorrection,
  canDecideCorrection,
  buildCorrectionRequest,
  validateDecision,
  validBusinessDate,
} from './attendance-correction.validation';

import type {
  CorrectionScope,
  CorrectionStatus,
  CorrectionSummary,
  CorrectionDetail,
  CorrectionDraft,
  CorrectionDecision,
} from './attendance-correction.models';

@Component({
  selector: 'app-attendance-corrections',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './attendance-corrections.html',
  styleUrl: './attendance-corrections.scss',
})
export class AttendanceCorrections {
  private readonly auth = inject(AuthService);
  private readonly api = inject(
    AttendanceCorrectionApiService,
  );
  private readonly attendance = inject(
    AttendanceApiService,
  );
  private readonly identity = inject(
    AttendanceIdentityService,
  );

  private destroyed = false;

  readonly role = computed(() => {
    const profile = this.auth.profile();

    return profile?.isActive
      && profile.emailConfirmed
      ? profile.role
      : '';
  });

  readonly scopes = computed(() =>
    allowedCorrectionScopes(this.role()),
  );

  readonly scope = signal<CorrectionScope>('Own');
  readonly employee =
    signal<AttendanceEmployeeIdentity | null>(null);

  readonly rows = signal<CorrectionSummary[]>([]);
  readonly detail = signal<CorrectionDetail | null>(null);
  readonly original =
    signal<AttendanceSessionResponse | null>(null);

  readonly checkedDate = signal('');
  readonly loading = signal(false);
  readonly checking = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  readonly page = signal(1);
  readonly pageSize = 20;
  readonly total = signal(0);

  readonly status = signal<CorrectionStatus | ''>('');
  readonly fromDate = signal('');
  readonly toDate = signal('');

  readonly today = signal(businessDateInColombo());
  readonly locations = ATTENDANCE_LOCATIONS;

  readonly draft = signal<CorrectionDraft>({
    businessDate: this.today(),
    clockIn: '',
    clockOut: '',
    location: 'Office',
    reason: '',
  });

  readonly comment = signal('');
  readonly decisionChoice =
    signal<CorrectionDecision | null>(null);

  readonly busy = computed(() =>
    this.loading() || this.checking() || this.saving(),
  );

  readonly submitAllowed = computed(() =>
    this.scope() === 'Own'
    && canSubmitCorrection(this.role())
    && !!this.employee()?.isActive
    && !this.busy()
    && this.checkedDate() === this.draft().businessDate
    && !!this.checkedDate(),
  );

  readonly decisionAllowed = computed(() => {
    const detail = this.detail();

    return !!detail
      && !this.busy()
      && canDecideCorrection(
        this.role(),
        this.scope(),
        detail.request,
        this.employee()?.id ?? null,
      );
  });

  readonly snapshots = computed(() => {
    const detail = this.detail();

    if (!detail) return [];

    return [
      detail.original,
      detail.proposed,
      ...(detail.applied ? [detail.applied] : []),
    ];
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
    });

    this.scope.set(
      this.role() === 'CEO' ? 'Inbox' : 'Own',
    );

    void this.initialize();
  }

  private userId(): string {
    return this.auth.profile()?.userId ?? '';
  }

  private current(userId: string): boolean {
    return !this.destroyed
      && !!userId
      && this.userId() === userId
      && this.scopes().includes(this.scope());
  }

  private message(error: unknown): string {
    const value = error as {
      status?: number;
      error?: { message?: string };
      message?: string;
    };

    if (value.status === 409) {
      return value.error?.message
        ?? 'The record changed. Refresh before trying again.';
    }

    if (value.status === 0) {
      return 'Backend unavailable. Check your connection.';
    }

    return value.error?.message
      ?? value.message
      ?? 'Unable to complete the request.';
  }

  async initialize(): Promise<void> {
    const userId = this.userId();

    if (!this.current(userId)) {
      this.error.set('Access denied.');
      return;
    }

    this.loading.set(true);
    this.employee.set(null);

    try {
      if (canSubmitCorrection(this.role())) {
        const employee = await this.identity.resolve(userId);

        if (!this.current(userId)) return;

        this.employee.set(employee);
      }
    } catch (error) {
      if (this.current(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.loading.set(false);
    }

    if (this.current(userId)) {
      await this.load();
    }
  }

  private visible(row: CorrectionSummary): boolean {
    if (this.scope() === 'Own') {
      return !!this.employee()
        && row.employeeId.toLowerCase()
          === this.employee()!.id.toLowerCase();
    }

    return (
      this.role() === 'HRManager'
      && row.requesterRole === 'Employee'
      && row.requiredApproverRole === 'HRManager'
    ) || (
      this.role() === 'CEO'
      && row.requesterRole === 'HRManager'
      && row.requiredApproverRole === 'CEO'
    );
  }

  async load(): Promise<void> {
    if (this.busy()) return;

    const userId = this.userId();

    this.rows.set([]);
    this.total.set(0);
    this.detail.set(null);
    this.decisionChoice.set(null);
    this.comment.set('');
    this.error.set('');

    if (!this.current(userId)) {
      this.error.set('Access denied.');
      return;
    }

    if (this.scope() === 'Own' && !this.employee()) {
      this.error.set(
        'An active linked employee profile is required.',
      );
      return;
    }

    const from = this.fromDate();
    const to = this.toDate();

    if (
      (from && !validBusinessDate(from))
      || (to && !validBusinessDate(to))
      || (from && to && from > to)
      || from > businessDateInColombo()
      || to > businessDateInColombo()
    ) {
      this.error.set('Select a valid date range.');
      return;
    }

    this.loading.set(true);

    try {
      const response = await firstValueFrom(
        this.api.getCorrections({
          scope: this.scope(),
          status: this.status() || undefined,
          fromDate: from || undefined,
          toDate: to || undefined,
          page: this.page(),
          pageSize: this.pageSize,
        }),
      );

      if (!this.current(userId)) return;

      if (
        !Array.isArray(response.items)
        || response.page !== this.page()
        || response.items.some(row => !this.visible(row))
      ) {
        throw new Error(
          'Unexpected correction response. Refresh required.',
        );
      }

      this.rows.set(response.items);
      this.total.set(response.totalCount);
    } catch (error) {
      if (this.current(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.loading.set(false);
    }
  }

  async changeScope(scope: CorrectionScope): Promise<void> {
    if (this.busy() || !this.scopes().includes(scope)) {
      return;
    }

    this.scope.set(scope);
    this.page.set(1);
    this.status.set('');
    this.notice.set('');
    this.checkedDate.set('');
    this.original.set(null);

    await this.load();
  }

  async filter(): Promise<void> {
    this.page.set(1);
    await this.load();
  }

  async movePage(delta: number): Promise<void> {
    const next = this.page() + delta;

    if (
      this.busy()
      || next < 1
      || (next - 1) * this.pageSize >= this.total()
    ) return;

    this.page.set(next);
    await this.load();
  }

  updateDraft<K extends keyof CorrectionDraft>(
    key: K,
    value: CorrectionDraft[K],
  ): void {
    this.draft.update(draft => ({
      ...draft,
      [key]: value,
    }));

    if (key === 'businessDate') {
      this.checkedDate.set('');
      this.original.set(null);
      this.draft.update(draft => ({
        ...draft,
        clockIn: '',
        clockOut: '',
      }));
    }
  }

  async checkOriginal(): Promise<void> {
    if (this.busy() || this.scope() !== 'Own') return;

    const employee = this.employee();
    const date = this.draft().businessDate;
    const userId = this.userId();

    this.checkedDate.set('');
    this.original.set(null);
    this.error.set('');
    this.notice.set('');

    if (
      !this.current(userId)
      || !canSubmitCorrection(this.role())
      || !employee?.isActive
      || !validBusinessDate(date)
      || date < employee.joiningDate
      || date > businessDateInColombo()
    ) {
      this.error.set(
        'Select an eligible attendance date.',
      );
      return;
    }

    this.checking.set(true);

    try {
      const response = await firstValueFrom(
        this.attendance.getAttendance({
          employeeId: employee.id,
          fromDate: date,
          toDate: date,
          page: 1,
          pageSize: 2,
        }),
      );

      if (!this.current(userId)) return;

      if (
        !Array.isArray(response.items)
        || response.totalCount !== response.items.length
        || response.items.length > 1
        || response.items.some(row =>
          row.employeeId.toLowerCase()
            !== employee.id.toLowerCase()
          || row.businessDate !== date
        )
      ) {
        throw new Error(
          'Unable to verify the original attendance record.',
        );
      }

      this.original.set(response.items[0] ?? null);
      this.checkedDate.set(date);
    } catch (error) {
      if (this.current(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.checking.set(false);
    }
  }

  async submit(): Promise<void> {
    if (!this.submitAllowed()) return;

    const userId = this.userId();

    if (!this.current(userId)) return;

    this.error.set('');
    this.notice.set('');

    try {
      const employee = this.employee()!;

      const request = buildCorrectionRequest(
        this.draft(),
        employee.joiningDate,
        this.original(),
        employee.id,
      );

      this.saving.set(true);

      const result = await firstValueFrom(
        this.api.createCorrection(request),
      );

      if (!this.current(userId)) return;

      if (
        !result.request?.id
        || !this.visible(result.request)
        || result.request.status !== 'Pending'
        || result.request.businessDate !== request.businessDate
      ) {
        throw new Error(
          'Submission response could not be verified. Check history.',
        );
      }

      this.checkedDate.set('');
      this.original.set(null);

      this.draft.update(draft => ({
        ...draft,
        reason: '',
        clockIn: '',
        clockOut: '',
      }));

      this.saving.set(false);
      this.status.set('');
      this.page.set(1);

      await this.load();

      if (this.current(userId)) {
        this.detail.set(result);
        this.notice.set(
          'Correction submitted for independent approval.',
        );
      }
    } catch (error) {
      if (this.current(userId)) {
        this.error.set(this.message(error));
        this.checkedDate.set('');
        this.original.set(null);
      }
    } finally {
      this.saving.set(false);
    }
  }

  async openDetail(row: CorrectionSummary): Promise<void> {
    if (this.busy() || !this.visible(row)) return;

    const userId = this.userId();

    this.detail.set(null);
    this.comment.set('');
    this.decisionChoice.set(null);
    this.error.set('');
    this.loading.set(true);

    try {
      const result = await firstValueFrom(
        this.api.getCorrection(row.id),
      );

      if (!this.current(userId)) return;

      if (
        result.request?.id !== row.id
        || !this.visible(result.request)
      ) {
        throw new Error(
          'Correction detail could not be verified.',
        );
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

  chooseDecision(decision: CorrectionDecision): void {
    if (this.decisionAllowed()) {
      this.decisionChoice.set(decision);
    }
  }

  async confirmDecision(): Promise<void> {
    const choice = this.decisionChoice();
    const detail = this.detail();

    if (!choice || !detail || !this.decisionAllowed()) {
      return;
    }

    const userId = this.userId();

    if (!this.current(userId)) return;

    this.error.set('');
    this.notice.set('');

    try {
      const comment = validateDecision(
        choice,
        this.comment(),
        detail.request.rowVersion,
      );

      this.saving.set(true);

      const result = await firstValueFrom(
        this.api.decideCorrection(detail.request.id, {
          decision: choice,
          comment,
          rowVersion: detail.request.rowVersion,
          idempotencyKey: crypto.randomUUID(),
        }),
      );

      if (!this.current(userId)) return;

      if (
        result.request?.id !== detail.request.id
        || !this.visible(result.request)
        || result.request.status !== choice
      ) {
        throw new Error(
          'Decision response could not be verified. Refresh.',
        );
      }

      this.saving.set(false);

      await this.load();

      if (this.current(userId)) {
        this.detail.set(result);
        this.notice.set(`Correction ${choice.toLowerCase()}.`);
      }
    } catch (error) {
      if (this.current(userId)) {
        this.error.set(this.message(error));

        if (this.saving()) {
          this.detail.set(null);
          this.decisionChoice.set(null);
        }
      }
    } finally {
      this.saving.set(false);
    }
  }
}
