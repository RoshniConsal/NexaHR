import { Component, DestroyRef, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';

import { AccountsApiService } from '../../services/accounts-api.service';
import type {
  AccountResponse,
  AccountQuery,
} from '../../models/accounts.models';
import type { AppRole } from '../../../../core/auth/auth.models';

@Component({
  selector: 'app-accounts',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './accounts.html',
  styleUrl: './accounts.scss',
})
export class Accounts {
  private readonly api = inject(AccountsApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly auth = inject(AuthService);

  readonly selectedAccount = signal<AccountResponse | null>(null);
  readonly detailLoading = signal(false);
  readonly detailError = signal('');
  readonly saving = signal(false);
  readonly actionError = signal('');
  readonly actionSuccess = signal('');
  readonly confirming = signal(false);
  readonly privileged = signal(false);
  readonly refreshRequired = signal(false);

  private privilegedUserId: string | null = null;

  reason = '';

  readonly accounts = signal<AccountResponse[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly totalCount = signal(0);
  readonly page = signal(1);
  readonly pageSize = 20;

  search = '';
  role: AppRole | '' = '';
  status: '' | 'active' | 'inactive' = '';

  constructor() {
    this.load();
    this.loadPrivilege();
  }

  private loadPrivilege(): void {
    this.privileged.set(false);
    this.privilegedUserId = null;

    const profile = this.auth.profile();

    if (
      !profile ||
      profile.role !== 'HRManager' ||
      !profile.isActive ||
      !profile.emailConfirmed
    ) return;

    this.api.getAccount(profile.userId).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: account => {
        const current = this.auth.profile();

        this.privileged.set(
          current?.userId === profile.userId &&
          current.role === 'HRManager' &&
          current.isActive === true &&
          current.emailConfirmed === true &&
          account.accountId === profile.userId &&
          account.role === 'HRManager' &&
          account.isActive === true &&
          account.emailConfirmed === true &&
          account.hasPrivilegedAccess === true,
        );

        this.privilegedUserId = this.privileged()
          ? profile.userId
          : null;
      },
      error: () => {
        this.privileged.set(false);
        this.privilegedUserId = null;
      },
    });
  }

  openAccount(accountId: string): void {
    if (this.detailLoading() || this.saving()) return;

    this.selectedAccount.set(null);
    this.detailError.set('');
    this.actionError.set('');
    this.actionSuccess.set('');
    this.confirming.set(false);
    this.reason = '';
    this.detailLoading.set(true);

    this.api.getAccount(accountId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.detailLoading.set(false)),
    ).subscribe({
      next: account => {
        if (!account || account.accountId !== accountId) {
          this.detailError.set('Unexpected account response.');
          return;
        }

        this.selectedAccount.set(account);
        this.refreshRequired.set(false);
      },
      error: err => {
        this.detailError.set(
          err.status === 403 || err.status === 404
            ? 'This account is unavailable or outside your access.'
            : err.status === 401
              ? 'Please sign in again.'
              : 'Unable to load account details.',
        );
      },
    });
  }

  closeAccount(): void {
    if (this.detailLoading() || this.saving()) return;

    this.selectedAccount.set(null);
    this.detailError.set('');
    this.actionError.set('');
    this.confirming.set(false);
    this.reason = '';
  }

  canChangeStatus(account: AccountResponse): boolean {
    const profile = this.auth.profile();

    if (
      !profile ||
      profile.role !== 'HRManager' ||
      !profile.isActive ||
      !profile.emailConfirmed ||
      profile.userId === account.accountId
    ) return false;

    if (
      account.role === 'Candidate' ||
      account.role === 'Employee'
    ) return true;

    return this.privileged() &&
      this.privilegedUserId === profile.userId &&
      (account.role === 'CEO' || account.role === 'HRManager');
  }

  beginStatusChange(): void {
    const account = this.selectedAccount();

    if (
      !account ||
      !this.canChangeStatus(account) ||
      this.saving() ||
      this.loading() ||
      this.refreshRequired()
    ) {
      return;
    }

    this.reason = '';
    this.actionError.set('');
    this.actionSuccess.set('');
    this.confirming.set(true);
  }

  cancelStatusChange(): void {
    if (this.saving()) return;

    this.confirming.set(false);
    this.reason = '';
    this.actionError.set('');
  }

  changeStatus(): void {
    const account = this.selectedAccount();

    if (
      !account ||
      !this.confirming() ||
      this.saving() ||
      this.loading() ||
      this.refreshRequired() ||
      !this.canChangeStatus(account)
    ) return;

    const reason = this.reason.trim();

    this.actionError.set('');
    this.actionSuccess.set('');

    if (reason.length < 3 || this.reason.length > 500) {
      this.actionError.set('Enter a reason of 3 to 500 characters.');
      return;
    }

    const targetStatus = !account.isActive;

    this.saving.set(true);

    this.api.changeStatus(account.accountId, {
      isActive: targetStatus,
      reason,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: response => {
        const updated = response.account;

        if (
          !response.success ||
          !updated ||
          updated.accountId !== account.accountId ||
          updated.isActive !== targetStatus
        ) {
          this.refreshRequired.set(true);
          this.confirming.set(false);
          this.reason = '';

          this.actionError.set(
            'The account change was not confirmed. Refresh before retrying.',
          );
          return;
        }

        this.selectedAccount.set(updated);
        this.confirming.set(false);
        this.reason = '';

        this.actionSuccess.set(
          targetStatus
            ? 'Account activated successfully.'
            : 'Account deactivated successfully.',
        );

        this.saving.set(false);
        this.load(1);
      },
      error: err => {
        this.refreshRequired.set(true);
        this.confirming.set(false);
        this.reason = '';

        this.actionError.set(
          err.status === 403
            ? 'You do not have permission to change this account.'
            : err.status === 401
              ? 'Please sign in again.'
              : err.status === 409 || err.status === 400
                ? 'This change was rejected. Refresh the account before retrying.'
                : 'Unable to confirm the change. Refresh before retrying.',
        );
      },
    });
  }

  load(page = 1): void {
    if (this.loading() || this.saving()) return;

    this.page.set(page);
    this.loading.set(true);
    this.error.set('');
    this.accounts.set([]);
    this.totalCount.set(0);

    const query: AccountQuery = {
      page,
      pageSize: this.pageSize,
    };

    if (this.search.trim()) {
      query.search = this.search.trim();
    }

    if (this.role) {
      query.role = this.role;
    }

    if (this.status) {
      query.isActive = this.status === 'active';
    }

    this.api.getAccounts(query).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: response => {
        if (
          !Array.isArray(response.items) ||
          !Number.isInteger(response.totalCount) ||
          response.totalCount < 0
        ) {
          this.error.set('Unexpected account response.');
          return;
        }

        this.accounts.set(response.items);
        this.totalCount.set(response.totalCount);
        this.page.set(page);
      },
      error: err => {
        this.error.set(
          err.status === 403
            ? 'You do not have permission to view accounts.'
            : err.status === 401
              ? 'Please sign in again.'
              : err.status === 0
                ? 'Unable to connect to the server.'
                : 'Unable to load accounts. Please try again.',
        );
      },
    });
  }

  clearFilters(): void {
    if (this.loading() || this.saving()) return;

    this.search = '';
    this.role = '';
    this.status = '';
    this.load();
  }

  totalPages(): number {
    return Math.max(
      1,
      Math.ceil(this.totalCount() / this.pageSize),
    );
  }

  roleLabel(role: AppRole): string {
    return role === 'HRManager' ? 'HR Manager' : role;
  }

  initials(name: string): string {
    return name.trim().split(/\s+/)
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join('') || '?';
  }
}
