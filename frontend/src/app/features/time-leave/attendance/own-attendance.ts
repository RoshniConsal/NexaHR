import {
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';

import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import {
  AuthService,
} from '../../../core/auth/auth.service';

import {
  AttendanceApiService,
} from './attendance-api.service';

import {
  AttendanceIdentityService,
} from './attendance-identity.service';

import {
  ATTENDANCE_LOCATIONS,
  businessDateInColombo,
  canClockOut,
} from './attendance.models';

import type {
  AttendanceLocation,
  AttendanceSessionResponse,
} from './attendance.models';

import type {
  AttendanceEmployeeIdentity,
} from './attendance-identity.models';

@Component({
  selector: 'app-own-attendance',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './own-attendance.html',
  styleUrl: './own-attendance.scss',
})
export class OwnAttendance {
  private readonly auth = inject(AuthService);
  private readonly api = inject(AttendanceApiService);
  private readonly identity =
    inject(AttendanceIdentityService);

  private readonly destroyRef = inject(DestroyRef);

  private destroyed = false;

  readonly locations = ATTENDANCE_LOCATIONS;

  readonly employee =
    signal<AttendanceEmployeeIdentity | null>(null);

  readonly today = signal(businessDateInColombo());

  readonly todaySession =
    signal<AttendanceSessionResponse | null>(null);

  readonly rows =
    signal<AttendanceSessionResponse[]>([]);

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly ready = signal(false);
  readonly historyReady = signal(false);

  readonly error = signal('');
  readonly notice = signal('');

  readonly page = signal(1);
  readonly pageSize = 20;
  readonly total = signal(0);

  readonly location =
    signal<AttendanceLocation>('Office');

  readonly fromDate = signal('');
  readonly toDate = signal('');

  readonly appliedFrom = signal('');
  readonly appliedTo = signal('');

  readonly detail =
    signal<AttendanceSessionResponse | null>(null);

  readonly eligible = computed(() => {
    const employee = this.employee();

    return !!employee
      && employee.isActive
      && employee.joiningDate <= this.today();
  });

  readonly clockInAllowed = computed(() =>
    this.ready()
    && this.eligible()
    && !this.loading()
    && !this.saving()
    && !this.todaySession(),
  );

  readonly clockOutAllowed = computed(() => {
    const session = this.todaySession();

    return this.ready()
      && this.eligible()
      && !this.loading()
      && !this.saving()
      && !!session
      && canClockOut(session, this.today());
  });

  readonly statusLabel = computed(() => {
    if (!this.ready()) {
      return 'Not available';
    }

    const session = this.todaySession();

    return session
      ? this.formatStatus(session.status)
      : 'No attendance recorded';
  });

  constructor() {
    const timer = setInterval(() => {
      const date = businessDateInColombo();

      if (date !== this.today()) {
        this.today.set(date);
        this.ready.set(false);

        if (!this.saving() && !this.loading()) {
          void this.refresh();
        }
      }
    }, 15000);

    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      clearInterval(timer);
    });

    void this.refresh();
  }

  private currentUserId(): string | null {
    const profile = this.auth.profile();

    if (
      !profile
      || !profile.isActive
      || !profile.emailConfirmed
      || !['Employee', 'HRManager'].includes(profile.role)
    ) {
      return null;
    }

    return profile.userId;
  }

  private stillCurrent(userId: string): boolean {
    return !this.destroyed
      && this.currentUserId() === userId;
  }

  private message(error: unknown): string {
    const value = error as {
      status?: number;
      error?: { message?: unknown };
    };

    if (value?.status === 0) {
      return 'Cannot connect to the server. Please retry.';
    }

    if (value?.status === 409) {
      return 'Attendance changed or conflicts with current '
        + 'rules. Refresh before trying again.';
    }

    if (typeof value?.error?.message === 'string') {
      return value.error.message;
    }

    return error instanceof Error
      ? error.message
      : 'Unable to complete the request. Please retry.';
  }

  async refresh(): Promise<void> {
    if (this.loading() || this.saving()) {
      return;
    }

    this.loading.set(true);
    this.ready.set(false);
    this.historyReady.set(false);
    this.error.set('');
    this.employee.set(null);
    this.todaySession.set(null);
    this.rows.set([]);
    this.total.set(0);
    this.detail.set(null);

    const userId = this.currentUserId();

    try {
      if (!userId) {
        throw new Error('Attendance access is unavailable.');
      }

      const employee = await this.identity.resolve(userId);

      if (!this.stillCurrent(userId)) {
        return;
      }

      if (!employee) {
        throw new Error(
          'An active linked employee profile is required.',
        );
      }

      this.employee.set(employee);

      await this.loadToday(employee.id, userId);
      await this.loadHistory(employee.id, userId);
    } catch (error) {
      if (!this.destroyed) {
        this.error.set(this.message(error));
      }
    } finally {
      this.loading.set(false);
    }
  }

  private verifyScope(
    rows: AttendanceSessionResponse[],
    employeeId: string,
  ): void {
    if (
      !Array.isArray(rows)
      || rows.some(row =>
        row.employeeId.toLowerCase()
        !== employeeId.toLowerCase(),
      )
    ) {
      throw new Error(
        'Attendance response could not be safely verified.',
      );
    }
  }

  private async loadToday(
    employeeId: string,
    userId: string,
  ): Promise<void> {
    const date = businessDateInColombo();

    this.today.set(date);

    const result = await firstValueFrom(
      this.api.getAttendance({
        employeeId,
        fromDate: date,
        toDate: date,
        page: 1,
        pageSize: 2,
      }),
    );

    if (!this.stillCurrent(userId)) {
      return;
    }

    this.verifyScope(result.items, employeeId);

    if (
      result.totalCount !== result.items.length
      || result.items.length > 1
      || result.items.some(row => row.businessDate !== date)
    ) {
      throw new Error(
        'Today’s attendance could not be verified.',
      );
    }

    if (date !== businessDateInColombo()) {
      throw new Error(
        'The business date changed. Please refresh.',
      );
    }

    this.todaySession.set(result.items[0] ?? null);
    this.ready.set(true);
  }

  private async loadHistory(
    employeeId: string,
    userId: string,
  ): Promise<void> {
    this.historyReady.set(false);

    const result = await firstValueFrom(
      this.api.getAttendance({
        employeeId,
        fromDate: this.appliedFrom() || undefined,
        toDate: this.appliedTo() || undefined,
        page: this.page(),
        pageSize: this.pageSize,
      }),
    );

    if (!this.stillCurrent(userId)) {
      return;
    }

    this.verifyScope(result.items, employeeId);

    this.rows.set(result.items);
    this.total.set(result.totalCount);
    this.historyReady.set(true);
  }

  async applyFilters(): Promise<void> {
    if (this.loading() || this.saving()) {
      return;
    }

    const from = this.fromDate();
    const to = this.toDate();
    const today = businessDateInColombo();

    if (
      (from && to && from > to)
      || (from && from > today)
      || (to && to > today)
    ) {
      this.error.set(
        'Select a valid date range without future dates.',
      );
      return;
    }

    this.appliedFrom.set(from);
    this.appliedTo.set(to);
    this.page.set(1);

    await this.refresh();
  }

  async clearFilters(): Promise<void> {
    this.fromDate.set('');
    this.toDate.set('');
    await this.applyFilters();
  }

  async changePage(page: number): Promise<void> {
    if (
      this.loading()
      || this.saving()
      || page < 1
      || (page - 1) * this.pageSize >= this.total()
    ) {
      return;
    }

    this.page.set(page);
    await this.refresh();
  }

  async clockIn(): Promise<void> {
    if (!this.clockInAllowed()) {
      return;
    }

    if (!this.locations.includes(this.location())) {
      return;
    }

    await this.performAction('in');
  }

  async clockOut(): Promise<void> {
    if (!this.clockOutAllowed()) {
      return;
    }

    await this.performAction('out');
  }

  private async performAction(
    action: 'in' | 'out',
  ): Promise<void> {
    const userId = this.currentUserId();
    const employee = this.employee();
    const session = this.todaySession();

    if (!userId || !employee || !this.eligible()) {
      return;
    }

    if (businessDateInColombo() !== this.today()) {
      this.ready.set(false);
      this.error.set('Business date changed. Refresh first.');
      return;
    }

    this.saving.set(true);
    this.error.set('');
    this.notice.set('');

    let failure = '';

    try {
      if (action === 'out' && !session) {
        throw new Error('No open attendance session.');
      }

      const response = await firstValueFrom(
        action === 'in'
          ? this.api.clockIn({
              location: this.location(),
            })
          : this.api.clockOut({
              attendanceId: session!.id,
              rowVersion: session!.rowVersion,
            }),
      );

      if (!this.stillCurrent(userId)) {
        return;
      }

      this.verifyScope([response], employee.id);

      if (
        !response.id
        || !response.rowVersion
        || (action === 'out' && response.id !== session!.id)
        || (action === 'in' && response.status !== 'ClockedIn')
        || (action === 'out' && response.status !== 'ClockedOut')
      ) {
        throw new Error(
          'Attendance result could not be verified. Refresh.',
        );
      }

      this.todaySession.set(response);

      this.notice.set(
        action === 'in'
          ? 'Clock-in recorded successfully.'
          : 'Clock-out recorded successfully.',
      );
    } catch (error) {
      failure = this.message(error);
    } finally {
      this.saving.set(false);
      this.ready.set(false);
    }

    if (this.stillCurrent(userId)) {
      await this.refresh();

      if (failure) {
        this.error.set(failure);
      }
    }
  }

  async openDetails(
    row: AttendanceSessionResponse,
  ): Promise<void> {
    const userId = this.currentUserId();
    const employee = this.employee();

    if (
      !userId
      || !employee
      || this.loading()
      || this.saving()
      || row.employeeId.toLowerCase()
        !== employee.id.toLowerCase()
    ) {
      return;
    }

    this.loading.set(true);
    this.detail.set(null);
    this.error.set('');

    try {
      const result = await firstValueFrom(
        this.api.getAttendanceById(row.id),
      );

      if (!this.stillCurrent(userId)) {
        return;
      }

      this.verifyScope([result], employee.id);

      if (result.id !== row.id) {
        throw new Error('Unexpected attendance record.');
      }

      this.detail.set(result);
    } catch (error) {
      this.error.set(this.message(error));
    } finally {
      this.loading.set(false);
    }
  }

  formatStatus(status: string): string {
    const labels: Record<string, string> = {
      ClockedIn: 'Clocked In',
      ClockedOut: 'Clocked Out',
      Incomplete: 'Incomplete',
      OnApprovedLeave: 'On Approved Leave',
      NotClockedIn: 'Not Clocked In',
      NonWorkingDay: 'Non-working Day',
    };

    return labels[status] ?? 'Unknown status';
  }

  duration(minutes: number | null): string {
    if (
      minutes === null
      || !Number.isFinite(minutes)
      || minutes < 0
    ) {
      return '—';
    }

    const total = Math.floor(minutes);

    return `${Math.floor(total / 60)}h ${total % 60}m`;
  }
}
