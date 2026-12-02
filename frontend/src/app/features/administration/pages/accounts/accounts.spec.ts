import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Accounts } from './accounts';
import { AccountsApiService } from '../../services/accounts-api.service';
import { AuthService } from '../../../../core/auth/auth.service';

import type {
  AccountResponse,
  AccountListResponse,
  AccountOperationResponse,
} from '../../models/accounts.models';

import type {
  UserProfile,
} from '../../../../core/auth/auth.models';

describe('Accounts', () => {
  let fixture: ComponentFixture<Accounts>;
  let component: Accounts;

  const actorId = '11111111-1111-4111-8111-111111111111';
  const targetId = '22222222-2222-4222-8222-222222222222';

  const actor: UserProfile = {
    userId: actorId,
    fullName: 'Test HR Manager',
    email: 'hr@example.test',
    phoneNumber: null,
    role: 'HRManager',
    emailConfirmed: true,
    isActive: true,
  };

  const candidate: AccountResponse = {
    accountId: targetId,
    fullName: 'Test Candidate',
    email: 'candidate@example.test',
    role: 'Candidate',
    isActive: true,
    emailConfirmed: true,
    hasPrivilegedAccess: false,
    createdAtUtc: '2026-12-01T08:00:00Z',
    updatedAtUtc: null,
    deactivatedAtUtc: null,
  };

  const privilegedActor: AccountResponse = {
    ...candidate,
    accountId: actorId,
    fullName: actor.fullName,
    email: actor.email,
    role: 'HRManager',
    hasPrivilegedAccess: true,
  };

  const ceo: AccountResponse = {
    ...candidate,
    role: 'CEO',
  };

  const list: AccountListResponse = {
    items: [candidate],
    page: 1,
    pageSize: 20,
    totalCount: 1,
  };

  const inactive: AccountResponse = {
    ...candidate,
    isActive: false,
    deactivatedAtUtc: '2026-12-02T08:00:00Z',
  };

  const success: AccountOperationResponse = {
    success: true,
    code: 'success',
    message: 'Account updated.',
    account: inactive,
  };

  const profile = signal<UserProfile | null>(actor);

  const api = {
    getAccounts: vi.fn(),
    getAccount: vi.fn(),
    changeStatus: vi.fn(),
  };

  function create(): void {
    fixture = TestBed.createComponent(Accounts);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function prepareChange(): void {
    component.openAccount(targetId);
    component.beginStatusChange();
    component.reason = 'Approved account status change';
  }

  beforeEach(async () => {
    vi.resetAllMocks();

    profile.set(actor);

    api.getAccounts.mockReturnValue(of(list));

    api.getAccount.mockImplementation((id: string) =>
      id === actorId
        ? throwError(() => ({ status: 404 }))
        : of(candidate),
    );

    api.changeStatus.mockReturnValue(of(success));

    await TestBed.configureTestingModule({
      imports: [Accounts],
      providers: [
        {
          provide: AccountsApiService,
          useValue: api,
        },
        {
          provide: AuthService,
          useValue: { profile },
        },
      ],
    }).compileComponents();
  });

  it('creates the accounts component', () => {
    create();
    expect(component).toBeTruthy();
  });

  it('loads the first page with the expected page size', () => {
    create();

    expect(api.getAccounts).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
    });
  });

  it('renders returned account information', () => {
    create();

    const text = fixture.nativeElement.textContent;

    expect(text).toContain(candidate.fullName);
    expect(text).toContain(candidate.email);
  });

  it('displays the returned account count', () => {
    create();
    expect(component.totalCount()).toBe(1);
  });

  it('displays a loading state', () => {
    const pending = new Subject<AccountListResponse>();

    api.getAccounts.mockReturnValue(pending);

    create();

    expect(component.loading()).toBe(true);
    expect(fixture.nativeElement.textContent)
      .toContain('Loading accounts');

    pending.next(list);
    pending.complete();

    expect(component.loading()).toBe(false);
  });

  it('displays an empty state', () => {
    api.getAccounts.mockReturnValue(
      of({ ...list, items: [], totalCount: 0 }),
    );

    create();

    expect(fixture.nativeElement.textContent)
      .toContain('No accounts found');
  });

  it('sends trimmed search and selected filters', () => {
    create();

    component.search = '  candidate  ';
    component.role = 'Candidate';
    component.status = 'inactive';

    component.load();

    expect(api.getAccounts).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
      search: 'candidate',
      role: 'Candidate',
      isActive: false,
    });
  });

  it('clears filters and reloads the first page', () => {
    create();

    component.search = 'candidate';
    component.role = 'Candidate';
    component.status = 'active';

    component.clearFilters();

    expect(component.search).toBe('');
    expect(component.role).toBe('');
    expect(component.status).toBe('');

    expect(api.getAccounts).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
    });
  });

  it('loads the requested page', () => {
    create();

    component.load(2);

    expect(api.getAccounts).toHaveBeenLastCalledWith({
      page: 2,
      pageSize: 20,
    });

    expect(component.page()).toBe(2);
  });

  it('calculates pagination from the server count', () => {
    api.getAccounts.mockReturnValue(
      of({ ...list, totalCount: 45 }),
    );

    create();

    expect(component.totalPages()).toBe(3);
  });

  it('handles forbidden account list requests', () => {
    api.getAccounts.mockReturnValue(
      throwError(() => ({ status: 403 })),
    );

    create();

    expect(component.error()).toContain('permission');
    expect(component.accounts()).toEqual([]);
  });

  it('handles network failures', () => {
    api.getAccounts.mockReturnValue(
      throwError(() => ({ status: 0 })),
    );

    create();

    expect(component.error()).toContain('connect');
  });

  it('loads details using the exact account identifier', () => {
    create();

    component.openAccount(targetId);

    expect(api.getAccount).toHaveBeenLastCalledWith(targetId);
    expect(component.selectedAccount()).toEqual(candidate);
  });

  it('rejects a mismatched account detail response', () => {
    create();

    api.getAccount.mockReturnValue(of(privilegedActor));

    component.openAccount(targetId);

    expect(component.selectedAccount()).toBeNull();
    expect(component.detailError()).toContain('Unexpected');
  });

  it('handles inaccessible account details', () => {
    create();

    api.getAccount.mockReturnValue(
      throwError(() => ({ status: 404 })),
    );

    component.openAccount(targetId);

    expect(component.selectedAccount()).toBeNull();
    expect(component.detailError()).toContain('unavailable');
  });

  it('closes account details', () => {
    create();

    component.openAccount(targetId);
    component.closeAccount();

    expect(component.selectedAccount()).toBeNull();
  });

  it('allows ordinary HR to manage candidates and employees', () => {
    create();

    expect(component.canChangeStatus(candidate)).toBe(true);

    expect(component.canChangeStatus({
      ...candidate,
      role: 'Employee',
    })).toBe(true);
  });

  it('blocks ordinary HR from managing CEO and HR accounts', () => {
    create();

    expect(component.privileged()).toBe(false);
    expect(component.canChangeStatus(ceo)).toBe(false);

    expect(component.canChangeStatus({
      ...candidate,
      role: 'HRManager',
    })).toBe(false);
  });

  it('allows elevated actions after verified own account lookup', () => {
    api.getAccount.mockReturnValue(of(privilegedActor));

    create();

    expect(component.privileged()).toBe(true);
    expect(component.canChangeStatus(ceo)).toBe(true);
  });

  it('rejects a mismatched privileged identity', () => {
    api.getAccount.mockReturnValue(of({
      ...privilegedActor,
      accountId: targetId,
    }));

    create();

    expect(component.privileged()).toBe(false);
    expect(component.canChangeStatus(ceo)).toBe(false);
  });

  it('blocks elevated actions after the session identity changes', () => {
    api.getAccount.mockReturnValue(of(privilegedActor));

    create();

    profile.set({
      ...actor,
      userId: '33333333-3333-4333-8333-333333333333',
    });

    expect(component.canChangeStatus(ceo)).toBe(false);
  });

  it('blocks changes to the current users own account', () => {
    api.getAccount.mockReturnValue(of(privilegedActor));

    create();

    expect(component.canChangeStatus(privilegedActor)).toBe(false);
  });

  it('blocks non-HR users from status changes', () => {
    create();

    profile.set({ ...actor, role: 'Employee' });

    expect(component.canChangeStatus(candidate)).toBe(false);
  });

  it('blocks status changes without an authenticated profile', () => {
    create();

    profile.set(null);

    expect(component.canChangeStatus(candidate)).toBe(false);
  });

  it('requires a valid reason before submission', () => {
    create();
    prepareChange();

    component.reason = '  a  ';
    component.changeStatus();

    expect(api.changeStatus).not.toHaveBeenCalled();
    expect(component.actionError()).toContain('3 to 500');
  });

  it('rejects a reason longer than 500 characters', () => {
    create();
    prepareChange();

    component.reason = 'a'.repeat(501);
    component.changeStatus();

    expect(api.changeStatus).not.toHaveBeenCalled();
  });

  it('cancels a status change without sending a request', () => {
    create();
    prepareChange();

    component.cancelStatusChange();
    component.changeStatus();

    expect(component.confirming()).toBe(false);
    expect(api.changeStatus).not.toHaveBeenCalled();
  });

  it('sends the exact deactivation payload and refreshes the list', () => {
    create();
    prepareChange();

    component.reason = '  Approved deactivation  ';
    component.changeStatus();

    expect(api.changeStatus).toHaveBeenCalledWith(targetId, {
      isActive: false,
      reason: 'Approved deactivation',
    });

    expect(component.selectedAccount()).toEqual(inactive);
    expect(component.actionSuccess()).toContain('deactivated');
    expect(api.getAccounts).toHaveBeenCalledTimes(2);
  });

  it('sends the correct activation payload', () => {
    create();

    api.getAccount.mockReturnValue(of(inactive));

    api.changeStatus.mockReturnValue(of({
      ...success,
      account: candidate,
    }));

    prepareChange();
    component.changeStatus();

    expect(api.changeStatus).toHaveBeenCalledWith(targetId, {
      isActive: true,
      reason: 'Approved account status change',
    });

    expect(component.actionSuccess()).toContain('activated');
  });

  it('prevents duplicate submissions while saving', () => {
    const pending = new Subject<AccountOperationResponse>();

    api.changeStatus.mockReturnValue(pending);

    create();
    prepareChange();

    component.changeStatus();
    component.changeStatus();

    expect(api.changeStatus).toHaveBeenCalledTimes(1);
    expect(component.saving()).toBe(true);

    pending.next(success);
    pending.complete();

    expect(component.saving()).toBe(false);
  });

  it('prevents list requests during a status change', () => {
    const pending = new Subject<AccountOperationResponse>();

    api.changeStatus.mockReturnValue(pending);

    create();
    prepareChange();

    component.changeStatus();
    component.load(2);
    component.clearFilters();

    expect(api.getAccounts).toHaveBeenCalledTimes(1);

    pending.next(success);
    pending.complete();

    expect(api.getAccounts).toHaveBeenCalledTimes(2);
  });

  it('requires refresh after an unsuccessful response', () => {
    api.changeStatus.mockReturnValue(of({
      ...success,
      success: false,
      account: null,
    }));

    create();
    prepareChange();

    component.changeStatus();

    expect(component.refreshRequired()).toBe(true);
    expect(component.actionSuccess()).toBe('');

    component.beginStatusChange();

    expect(component.confirming()).toBe(false);
  });

  it('rejects a status response for a different account', () => {
    api.changeStatus.mockReturnValue(of({
      ...success,
      account: {
        ...inactive,
        accountId: actorId,
      },
    }));

    create();
    prepareChange();

    component.changeStatus();

    expect(component.refreshRequired()).toBe(true);
    expect(component.actionSuccess()).toBe('');
  });

  it('requires refresh after a backend conflict', () => {
    api.changeStatus.mockReturnValue(
      throwError(() => ({ status: 409 })),
    );

    create();
    prepareChange();

    component.changeStatus();

    expect(component.refreshRequired()).toBe(true);
    expect(component.actionError()).toContain('rejected');

    component.openAccount(targetId);

    expect(component.refreshRequired()).toBe(false);
  });

  it('requires refresh after an uncertain network failure', () => {
    api.changeStatus.mockReturnValue(
      throwError(() => ({ status: 0 })),
    );

    create();
    prepareChange();

    component.changeStatus();

    expect(component.refreshRequired()).toBe(true);
    expect(component.actionSuccess()).toBe('');
    expect(component.saving()).toBe(false);

    component.beginStatusChange();
    component.changeStatus();

    expect(api.changeStatus).toHaveBeenCalledTimes(1);
  });
});
