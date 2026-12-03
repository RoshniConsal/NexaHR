import {
  Component,
  computed,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';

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
  businessDateInColombo,
} from '../attendance/attendance.models';

import {
  LeaveConfigurationApiService,
} from './leave-configuration-api.service';

import type {
  LeaveBalanceItem,
  LeaveEntitlement,
  LeaveLedgerEntry,
} from './leave-configuration.models';

import {
  validLeaveYear,
  validOpeningAllowance,
  validEntitlementReason,
  adjustedBalance,
  canSetOpeningAllowance,
  canAdjustAllowance,
} from './leave-configuration.validation';

@Component({
  selector: 'app-leave-entitlements',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './leave-entitlements.html',
  styleUrl: './leave-entitlements.scss',
})
export class LeaveEntitlements {
  private readonly api = inject(LeaveConfigurationApiService);
  private readonly directory = inject(AttendanceApiService);
  private readonly identity = inject(AttendanceIdentityService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  private destroyed = false;
  private readonly initialActor = this.auth.profile()?.userId;

  readonly role = computed(() => {
    const profile = this.auth.profile();

    return profile?.isActive
      && profile.emailConfirmed
      && profile.userId === this.initialActor
      ? profile.role : '';
  });

  readonly isHR = computed(
    () => this.role() === 'HRManager',
  );

  readonly allowed = computed(
    () => this.isHR() || this.role() === 'Employee',
  );

  readonly employees = signal<AttendanceEmployeeIdentity[]>([]);
  readonly employeeId = signal('');
  readonly year = signal(
    Number(businessDateInColombo().slice(0, 4)),
  );

  readonly employee = computed(() =>
    this.employees().find(
      row => row.id === this.employeeId(),
    ) ?? null,
  );

  readonly balances = signal<LeaveBalanceItem[]>([]);
  readonly entitlements = signal<LeaveEntitlement[]>([]);
  readonly ledger = signal<LeaveLedgerEntry[]>([]);

  readonly ledgerType = signal('');
  readonly page = signal(1);
  readonly pageSize = 20;
  readonly total = signal(0);

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  readonly selected = signal<LeaveBalanceItem | null>(null);
  readonly mode = signal<'opening' | 'adjustment' | null>(null);

  readonly days = signal<number | null>(null);
  readonly reason = signal('');
  readonly confirmed = signal(false);

  readonly busy = computed(
    () => this.loading() || this.saving(),
  );

  readonly eligible = computed(() => {
    const employee = this.employee();

    return this.isHR()
      && !!employee?.isActive
      && validLeaveYear(this.year())
      && this.year() >= Number(employee.joiningDate.slice(0, 4));
  });

  readonly proposedBalance = computed(() => {
    const days = this.days();
    const selected = this.selected();

    if (days === null || !selected) return null;

    if (this.mode() === 'opening') {
      return validOpeningAllowance(days) ? days : null;
    }

    if (selected.remainingDays === null) return null;

    return adjustedBalance(selected.remainingDays, days);
  });

  readonly valid = computed(() =>
    this.eligible()
    && this.selected() !== null
    && this.mode() !== null
    && this.proposedBalance() !== null
    && validEntitlementReason(this.reason())
    && this.confirmed(),
  );

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    void this.initialize();
  }

  private current(): boolean {
    return !this.destroyed && this.allowed();
  }

  private failure(error: unknown): string {
    const status = (error as { status?: number })?.status;

    if (status === 409) {
      return 'The balance or policy has changed. Refresh before retrying.';
    }

    if (status === 403 || status === 401) {
      return 'Access to this leave information is denied.';
    }

    if (status === 400) {
      return 'The server rejected the submitted values.';
    }

    return 'Unable to verify the operation. Refresh before retrying.';
  }

  async initialize(): Promise<void> {
    if (!this.current() || this.busy()) return;

    this.loading.set(true);
    this.error.set('');
    this.notice.set('');
    this.clearData();
    this.employees.set([]);
    this.employeeId.set('');

    try {
      if (this.isHR()) {
        const employees: AttendanceEmployeeIdentity[] = [];
        const ids = new Set<string>();
        let expectedTotal: number | undefined;

        for (let page = 1; page <= 1000; page++) {
          const result = await firstValueFrom(
            this.directory.getEmployeeDirectory(page, 100),
          );

          if (!this.current()) return;

          const data = result.data;

          if (!result.success
              || !data
              || data.page !== page
              || !Array.isArray(data.items)
              || !Number.isSafeInteger(data.totalCount)
              || data.totalCount < 0
              || data.pageSize < 1
              || data.items.length > data.pageSize
              || (expectedTotal !== undefined
                  && expectedTotal !== data.totalCount)) {
            throw new Error('Invalid employee directory');
          }

          expectedTotal = data.totalCount;

          for (const employee of data.items) {
            if (!employee.id
                || ids.has(employee.id)
                || typeof employee.fullName !== 'string'
                || typeof employee.joiningDate !== 'string'
                || typeof employee.isActive !== 'boolean') {
              throw new Error('Invalid employee identity');
            }

            ids.add(employee.id);
            employees.push(employee);
          }

          if (employees.length === expectedTotal) break;

          if (!data.items.length
              || employees.length > expectedTotal
              || page === 1000) {
            throw new Error('Incomplete employee directory');
          }
        }

        this.employees.set(employees);
      } else {
        const actor = this.initialActor;

        if (!actor) return;

        const employee = await this.identity.resolve(actor);

        if (!this.current()) return;

        if (!employee) {
          this.error.set('No active employee record is linked to your account.');
          return;
        }

        this.employees.set([employee]);
        this.employeeId.set(employee.id);
      }
    } catch (error) {
      if (this.current()) {
        this.error.set(this.failure(error));
      }
    } finally {
      if (!this.destroyed) this.loading.set(false);
    }

    if (this.current() && this.employeeId()) {
      await this.load();
    }
  }

  private clearData(): void {
    this.balances.set([]);
    this.entitlements.set([]);
    this.ledger.set([]);
    this.total.set(0);
    this.closeEditor();
  }

  changeEmployee(id: string): void {
    if (!this.isHR() || this.busy()) return;

    if (id && !this.employees().some(row => row.id === id)) return;

    this.employeeId.set(id);
    this.resetFilters();
  }

  changeYear(year: number): void {
    if (this.busy()) return;

    this.year.set(year);
    this.resetFilters();
  }

  private resetFilters(): void {
    this.clearData();
    this.ledgerType.set('');
    this.page.set(1);
    this.notice.set('');
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.current() || this.loading()) return;

    const employee = this.employee();
    const year = this.year();
    const type = this.ledgerType();
    const page = this.page();

    this.clearData();
    this.error.set('');

    if (!employee) return;

    if (!validLeaveYear(year)) {
      this.error.set('Enter a valid calendar year.');
      return;
    }

    this.loading.set(true);

    try {
      const [balances, entitlements, ledger] = await Promise.all([
        firstValueFrom(this.api.getBalances(employee.id, { year })),
        firstValueFrom(this.api.getEntitlements({
          employeeId: employee.id,
          year,
        })),
        firstValueFrom(this.api.getLedger(employee.id, {
          year,
          leaveTypeId: type || undefined,
          page,
          pageSize: this.pageSize,
        })),
      ]);

      if (!this.current()) return;

      if (balances.employeeId !== employee.id
          || balances.leaveYear !== year
          || !Array.isArray(balances.balances)
          || !Array.isArray(entitlements)
          || entitlements.some(row =>
            row.employeeId !== employee.id
            || row.leaveYear !== year)
          || ledger.employeeId !== employee.id
          || ledger.leaveYear !== year
          || ledger.page !== page
          || ledger.pageSize !== this.pageSize
          || (ledger.leaveTypeId ?? '') !== type
          || !Number.isSafeInteger(ledger.totalCount)
          || ledger.totalCount < 0
          || !Array.isArray(ledger.entries)
          || ledger.entries.length > this.pageSize
          || ledger.entries.some(row =>
            row.employeeId !== employee.id
            || row.leaveYear !== year
            || (!!type && row.leaveTypeId !== type))) {
        throw new Error('Unexpected leave scope');
      }

      this.balances.set(balances.balances);
      this.entitlements.set(entitlements);
      this.ledger.set(ledger.entries);
      this.total.set(ledger.totalCount);
    } catch (error) {
      if (this.current()) {
        this.clearData();
        this.error.set(this.failure(error));
      }
    } finally {
      if (!this.destroyed) this.loading.set(false);
    }
  }

  changeLedgerType(type: string): void {
    if (this.busy()) return;

    if (type && !this.balances().some(
      row => row.leaveTypeId === type,
    )) return;

    this.ledgerType.set(type);
    this.page.set(1);
    void this.load();
  }

  movePage(delta: number): void {
    const next = this.page() + delta;

    if (this.busy()
        || next < 1
        || (next - 1) * this.pageSize >= this.total()) return;

    this.page.set(next);
    void this.load();
  }

  typeName(id: string): string {
    return this.balances().find(
      row => row.leaveTypeId === id,
    )?.leaveTypeName ?? 'Historical leave type';
  }

  canOpen(row: LeaveBalanceItem): boolean {
    return this.eligible()
      && canSetOpeningAllowance(this.role(), row);
  }

  canAdjust(row: LeaveBalanceItem): boolean {
    return this.eligible()
      && canAdjustAllowance(this.role(), row);
  }

  openEditor(
    row: LeaveBalanceItem,
    mode: 'opening' | 'adjustment',
  ): void {
    if (this.busy()
        || !this.balances().includes(row)
        || (mode === 'opening'
          ? !this.canOpen(row)
          : !this.canAdjust(row))) return;

    this.selected.set(row);
    this.mode.set(mode);
    this.days.set(null);
    this.reason.set('');
    this.confirmed.set(false);
    this.notice.set('');
  }

  closeEditor(): void {
    this.selected.set(null);
    this.mode.set(null);
    this.days.set(null);
    this.reason.set('');
    this.confirmed.set(false);
  }

  changeDays(value: number | null): void {
    this.days.set(value);
    this.confirmed.set(false);
  }

  changeReason(value: string): void {
    this.reason.set(value);
    this.confirmed.set(false);
  }

  async save(): Promise<void> {
    const employee = this.employee();
    const selected = this.selected();
    const mode = this.mode();
    const days = this.days();
    const year = this.year();
    const expected = this.proposedBalance();

    if (!this.current()
        || !this.valid()
        || this.busy()
        || !employee
        || !selected
        || days === null
        || expected === null
        || !mode
        || !this.balances().includes(selected)
        || (mode === 'opening'
          ? !this.canOpen(selected)
          : !this.canAdjust(selected))) return;

    this.saving.set(true);
    this.error.set('');
    this.notice.set('');

    try {
      const reason = this.reason().trim();

      const result = await firstValueFrom(
        mode === 'opening'
          ? this.api.setOpeningAllowance(
              employee.id, year, selected.leaveTypeId,
              { openingAllowanceDays: days, reason },
            )
          : this.api.adjustBalance(
              employee.id, year, selected.leaveTypeId,
              {
                daysDelta: days,
                reason,
                rowVersion: selected.rowVersion!,
              },
            ),
      );

      if (!this.current()) return;

      if (result.entitlement.employeeId !== employee.id
          || result.entitlement.leaveTypeId !== selected.leaveTypeId
          || result.entitlement.leaveYear !== year
          || result.entitlement.remainingDays !== expected
          || result.entitlement.openingAllowanceDays !== (
            mode === 'opening'
              ? days : selected.openingAllowanceDays)
          || result.ledgerEntry.employeeId !== employee.id
          || result.ledgerEntry.leaveTypeId !== selected.leaveTypeId
          || result.ledgerEntry.leaveYear !== year
          || result.ledgerEntry.daysDelta !== days
          || result.ledgerEntry.balanceAfterDays !== expected) {
        throw new Error('Unexpected change response');
      }

      this.closeEditor();
      this.page.set(1);
      this.notice.set('Leave balance change confirmed by the server.');

      await this.load();
    } catch (error) {
      if (this.current()) {
        this.clearData();
        this.error.set(this.failure(error));
      }
    } finally {
      if (!this.destroyed) this.saving.set(false);
    }
  }
}
