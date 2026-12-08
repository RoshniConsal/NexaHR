import {
  Component, DestroyRef, computed, inject, signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { AttendanceApiService } from '../time-leave/attendance/attendance-api.service';
import type { AttendanceEmployeeIdentity } from '../time-leave/attendance/attendance-identity.models';

import { JiraApiService } from './jira-api.service';

import type {
  JiraAccount,
  JiraConnection,
  JiraEmployeeMapping,
  JiraVerificationMethod,
  UpdateJiraMappingRequest,
} from './jira.models';

import {
  canManageJira,
  validVersion,
  validAccountQuery,
  validMappingRequest,
} from './jira.validation';

@Component({
  selector: 'app-jira-mappings',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './jira-mappings.html',
  styleUrl: './jira-mappings.scss',
})
export class JiraMappingsPage {
  private readonly auth = inject(AuthService);
  private readonly api = inject(JiraApiService);
  private readonly directory = inject(AttendanceApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly actorId = this.auth.profile()?.userId;
  private destroyed = false;

  readonly authorized = computed(() => {
    const profile = this.auth.profile();

    return !!this.actorId
      && profile?.userId === this.actorId
      && profile.role === 'HRManager'
      && profile.isActive
      && profile.emailConfirmed;
  });

  readonly connection = signal<JiraConnection | null>(null);
  readonly employees = signal<AttendanceEmployeeIdentity[]>([]);
  readonly mappings = signal<JiraEmployeeMapping[]>([]);
  readonly employeeId = signal('');
  readonly employeeSearch = signal('');

  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  readonly page = signal(1);
  readonly total = signal(0);
  readonly pageSize = 20;

  readonly selectedMapping = signal<JiraEmployeeMapping | null>(null);
  readonly selectionReady = signal(false);

  readonly accounts = signal<JiraAccount[]>([]);
  readonly lookupText = signal('');
  readonly lookupMode = signal<'query' | 'accountId'>('query');
  readonly offset = signal(0);
  readonly hasMore = signal(false);
  readonly lookupDone = signal(false);

  readonly method = signal<JiraVerificationMethod>('AuthorizedLookup');
  readonly accountId = signal('');
  readonly selectedAccount = signal<JiraAccount | null>(null);
  readonly externalConfirmed = signal(false);
  readonly confirmed = signal(false);
  readonly removalConfirmed = signal(false);

  readonly manageable = computed(() => {
    const connection = this.connection();

    return this.authorized()
      && canManageJira('HRManager', connection)
      && connection?.isConfigured === true
      && validVersion(connection.configurationVersion);
  });

  readonly filteredEmployees = computed(() => {
    const search = this.employeeSearch().trim().toLowerCase();

    return this.employees().filter(employee =>
      !search ||
      `${employee.fullName} ${employee.employeeNumber}`
        .toLowerCase().includes(search),
    );
  });

  readonly selectedEmployee = computed(() =>
    this.employees().find(
      employee => employee.id === this.employeeId(),
    ) ?? null,
  );

  readonly request = computed<UpdateJiraMappingRequest | null>(() => {
    const connection = this.connection();
    const employee = this.selectedEmployee();
    const mapping = this.selectedMapping();

    if (
      !this.manageable()
      || !this.selectionReady()
      || !employee?.isActive
      || !validVersion(connection?.configurationVersion)
    ) return null;

    if (
      mapping &&
      mapping.configurationVersion !== connection.configurationVersion
    ) return null;

    const request: UpdateJiraMappingRequest = {
      jiraAccountId: this.accountId().trim(),
      verificationMethod: this.method(),
      expectedConfigurationVersion: connection.configurationVersion,
      expectedMappingVersion: mapping?.mappingVersion ?? 0,
      externalVerificationConfirmed:
        this.method() === 'ExternalVerification'
        && this.externalConfirmed(),
    };

    if (
      request.verificationMethod === 'AuthorizedLookup'
      && (
        this.selectedAccount()?.accountId !== request.jiraAccountId
        || !this.selectedAccount()?.isActive
      )
    ) return null;

    return validMappingRequest(request) ? request : null;
  });

  readonly canSave = computed(() =>
    !this.busy() && this.confirmed() && !!this.request(),
  );

  readonly canRemove = computed(() => {
    const mapping = this.selectedMapping();

    return this.manageable()
      && this.selectionReady()
      && !this.busy()
      && this.removalConfirmed()
      && mapping?.isActive === true
      && mapping.employeeId === this.employeeId()
      && mapping.configurationVersion ===
        this.connection()?.configurationVersion
      && validVersion(mapping.mappingVersion);
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    void this.refresh();
  }

  private current(): boolean {
    return !this.destroyed && this.authorized();
  }

  private message(error: unknown): string {
    switch ((error as { status?: number })?.status) {
      case 401:
        return 'Session expired. Please sign in again.';
      case 403:
        return 'Integration management permission is required.';
      case 404:
        return 'The requested employee, mapping or Jira account was not found.';
      case 409:
        return 'Mapping or configuration conflict. Refresh before trying again.';
      case 429:
        return 'Jira request limit reached. Try again later.';
      case 502:
      case 503:
      case 504:
        return 'Jira is currently unavailable.';
      default:
        return 'Unable to complete the request. Refresh and try again.';
    }
  }

  private resetLookup(): void {
    this.accounts.set([]);
    this.selectedAccount.set(null);
    this.accountId.set('');
    this.offset.set(0);
    this.hasMore.set(false);
    this.lookupDone.set(false);
    this.externalConfirmed.set(false);
    this.confirmed.set(false);
  }

  private resetSelection(): void {
    this.employeeId.set('');
    this.selectedMapping.set(null);
    this.selectionReady.set(false);
    this.removalConfirmed.set(false);
    this.resetLookup();
  }

  private async loadEmployees(): Promise<void> {
    const employees: AttendanceEmployeeIdentity[] = [];
    let expectedTotal: number | null = null;

    for (let page = 1; page <= 1000; page++) {
      const result = await firstValueFrom(
        this.directory.getEmployeeDirectory(page, 100),
      );

      if (!this.current()) return;

      const data = result.data;

      if (
        !result.success || !data
        || data.page !== page
        || !Array.isArray(data.items)
        || !Number.isSafeInteger(data.totalCount)
        || data.totalCount < 0
      ) throw new Error('Invalid employee directory');

      expectedTotal ??= data.totalCount;

      if (data.totalCount !== expectedTotal) {
        throw new Error('Employee directory changed');
      }

      employees.push(...data.items);

      if (employees.length === expectedTotal) {
        if (
          new Set(employees.map(employee => employee.id)).size
          !== employees.length
        ) throw new Error('Duplicate employee identity');

        this.employees.set(employees);
        return;
      }

      if (!data.items.length || employees.length > expectedTotal) {
        throw new Error('Incomplete employee directory');
      }
    }

    throw new Error('Employee directory pagination limit');
  }

  private async loadMappings(page: number): Promise<void> {
    const result = await firstValueFrom(
      this.api.getMappings({ page, pageSize: this.pageSize }),
    );

    if (!this.current()) return;

    if (
      result.page !== page
      || !Array.isArray(result.mappings)
      || !Number.isSafeInteger(result.totalCount)
      || result.totalCount < 0
    ) throw new Error('Invalid mapping list');

    this.mappings.set(result.mappings);
    this.total.set(result.totalCount);
    this.page.set(page);
  }

  async refresh(): Promise<void> {
    if (!this.current() || this.busy()) return;

    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    this.connection.set(null);
    this.employees.set([]);
    this.mappings.set([]);
    this.total.set(0);
    this.resetSelection();

    try {
      const connection = await firstValueFrom(
        this.api.getConnection(),
      );

      if (!this.current()) return;

      this.connection.set(connection);

      if (this.manageable()) {
        await this.loadEmployees();

        if (!this.current()) return;

        await this.loadMappings(1);
      }
    } catch (error) {
      if (this.current()) {
        this.error.set(this.message(error));
        this.connection.set(null);
      }
    } finally {
      this.busy.set(false);
    }
  }

  async changePage(page: number): Promise<void> {
    if (
      !this.current() || !this.manageable() || this.busy()
      || page < 1
      || (page - 1) * this.pageSize >= this.total()
    ) return;

    this.busy.set(true);
    this.error.set('');

    try {
      await this.loadMappings(page);
    } catch (error) {
      if (this.current()) this.error.set(this.message(error));
    } finally {
      this.busy.set(false);
    }
  }

  async selectEmployee(id: string): Promise<void> {
    if (!this.current() || !this.manageable() || this.busy()) return;

    this.resetSelection();
    this.error.set('');
    this.notice.set('');

    if (!id || !this.employees().some(employee => employee.id === id)) {
      return;
    }

    this.employeeId.set(id);
    this.busy.set(true);

    try {
      const result = await firstValueFrom(
        this.api.getMappings({
          employeeId: id, page: 1, pageSize: 100,
        }),
      );

      if (!this.current()) return;

      if (
        !Array.isArray(result.mappings)
        || result.totalCount !== result.mappings.length
        || result.mappings.some(item => item.employeeId !== id)
      ) throw new Error('Invalid employee mapping response');

      const active = result.mappings.filter(item => item.isActive);

      if (active.length > 1) {
        throw new Error('Duplicate active mappings');
      }

      const mapping = active[0] ?? null;

      if (mapping && !validVersion(mapping.mappingVersion)) {
        throw new Error('Invalid mapping version');
      }

      this.selectedMapping.set(mapping);
      this.selectionReady.set(true);
    } catch (error) {
      if (this.current()) this.error.set(this.message(error));
    } finally {
      this.busy.set(false);
    }
  }

  changeLookup(value: string): void {
    this.lookupText.set(value);
    this.resetLookup();
  }

  changeLookupMode(value: 'query' | 'accountId'): void {
    this.lookupMode.set(value);
    this.lookupText.set('');
    this.resetLookup();
  }

  changeMethod(value: JiraVerificationMethod): void {
    this.method.set(value);
    this.resetLookup();
  }

  changeAccountId(value: string): void {
    this.accountId.set(value);
    this.externalConfirmed.set(false);
    this.confirmed.set(false);
  }

  async lookup(startAt = 0): Promise<void> {
    if (
      !this.current() || !this.manageable() || this.busy()
      || !this.selectionReady()
    ) return;

    const value = this.lookupText().trim();

    const query = this.lookupMode() === 'query'
      ? { query: value, startAt }
      : { accountId: value, startAt: 0 };

    if (!validAccountQuery(query)) {
      this.error.set('Enter a valid Jira search or exact account ID.');
      return;
    }

    this.busy.set(true);
    this.error.set('');
    this.resetLookup();

    try {
      const result = await firstValueFrom(
        this.api.searchAccounts(query),
      );

      if (!this.current()) return;

      if (
        !Array.isArray(result.accounts)
        || result.startAt !== query.startAt
        || typeof result.hasMore !== 'boolean'
      ) throw new Error('Invalid account lookup response');

      this.accounts.set(result.accounts);
      this.offset.set(result.startAt);
      this.hasMore.set(result.hasMore);
      this.lookupDone.set(true);
    } catch (error) {
      if (this.current()) this.error.set(this.message(error));
    } finally {
      this.busy.set(false);
    }
  }

  chooseAccount(account: JiraAccount): void {
    if (
      !this.current() || this.busy() || !account.isActive
      || !this.accounts().some(item =>
        item.accountId === account.accountId && item.isActive)
    ) return;

    this.selectedAccount.set(account);
    this.accountId.set(account.accountId);
    this.confirmed.set(false);
  }

  async save(): Promise<void> {
    const request = this.request();
    const id = this.employeeId();

    if (!this.current() || !request || !this.canSave()) return;

    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    this.confirmed.set(false);

    try {
      const result = await firstValueFrom(
        this.api.updateMapping(id, request),
      );

      if (!this.current()) return;

      if (
        result.employeeId !== id
        || result.jiraAccountId !== request.jiraAccountId
        || result.isActive !== true
        || result.configurationVersion !== request.expectedConfigurationVersion
        || !validVersion(result.mappingVersion)
        || result.mappingVersion <= request.expectedMappingVersion
      ) throw new Error('Unexpected mapping response');

      this.selectedMapping.set(result);
      this.resetLookup();

      this.notice.set('Employee Jira mapping saved successfully.');

      await this.loadMappings(1);
    } catch (error) {
      if (this.current()) {
        this.selectionReady.set(false);
        this.error.set(this.message(error));
      }
    } finally {
      this.busy.set(false);
    }
  }

  async remove(): Promise<void> {
    const mapping = this.selectedMapping();
    const connection = this.connection();

    if (
      !this.current() || !this.canRemove()
      || !mapping || !validVersion(connection?.configurationVersion)
    ) return;

    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    this.removalConfirmed.set(false);

    try {
      const result = await firstValueFrom(
        this.api.removeMapping(
          mapping.employeeId,
          connection.configurationVersion,
          mapping.mappingVersion,
        ),
      );

      if (!this.current()) return;

      if (
        result.employeeId !== mapping.employeeId
        || result.mappingId !== mapping.mappingId
        || result.isActive !== false
        || !validVersion(result.mappingVersion)
        || result.mappingVersion <= mapping.mappingVersion
      ) throw new Error('Unexpected removal response');

      this.resetSelection();

      this.notice.set('Jira mapping removed successfully.');

      await this.loadMappings(1);
    } catch (error) {
      if (this.current()) {
        this.selectionReady.set(false);
        this.error.set(this.message(error));
      }
    } finally {
      this.busy.set(false);
    }
  }
}
