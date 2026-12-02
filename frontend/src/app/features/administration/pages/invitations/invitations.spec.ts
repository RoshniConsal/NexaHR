import { signal } from '@angular/core';
import {
  ComponentFixture,
  TestBed,
} from '@angular/core/testing';

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { of, Subject, throwError } from 'rxjs';

import { Invitations } from './invitations';
import { InvitationsApiService } from '../../services/invitations-api.service';
import { AccountsApiService } from '../../services/accounts-api.service';

import { AuthService } from '../../../../core/auth/auth.service';

import type {
  UserProfile,
} from '../../../../core/auth/auth.models';

import type {
  InvitationResponse,
  InvitationOperationResponse,
} from '../../models/invitations.models';

const HR_ID = 'hr-test-id';

const HR_PROFILE: UserProfile = {
  userId: HR_ID,
  fullName: 'Test HR Manager',
  email: 'hr@example.test',
  phoneNumber: null,
  role: 'HRManager',
  emailConfirmed: true,
  isActive: true,
};

const INVITATION: InvitationResponse = {
  invitationId: 'invitation-1',
  email: 'employee@example.test',
  role: 'Employee',
  status: 'Pending',
  issuedByUserId: HR_ID,
  createdAtUtc: '2026-12-01T08:00:00Z',
  expiresAtUtc: '2026-12-08T08:00:00Z',
  acceptedAtUtc: null,
  acceptedByUserId: null,
  revokedAtUtc: null,
  revokedByUserId: null,
  revocationReason: null,
  reissuedFromInvitationId: null,
};

function result(
  invitation: InvitationResponse,
  emailQueued = true,
): InvitationOperationResponse {
  return {
    success: true,
    code: 'success',
    message: 'Operation completed.',
    invitation,
    emailQueued,
  };
}

describe('Invitations', () => {
  let fixture: ComponentFixture<Invitations>;
  let component: Invitations;

  const profile = signal<UserProfile | null>(HR_PROFILE);

  const api = {
    getInvitations: vi.fn(),
    issue: vi.fn(),
    reissue: vi.fn(),
    revoke: vi.fn(),
  };

  const accountsApi = {
    getAccount: vi.fn(),
  };

  function listResponse(
    items: InvitationResponse[] = [INVITATION],
    totalCount = items.length,
    page = 1,
  ) {
    return {
      items,
      totalCount,
      page,
      pageSize: 20,
    };
  }

  function create(): void {
    fixture = TestBed.createComponent(Invitations);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function privilegedAccount() {
    return {
      accountId: HR_ID,
      role: 'HRManager',
      isActive: true,
      emailConfirmed: true,
      hasPrivilegedAccess: true,
    };
  }

  function prepareIssue(): void {
    component.beginIssue();
    component.issueEmail = ' employee@example.test ';
    component.issueRole = 'Employee';
  }

  beforeEach(async () => {
    vi.resetAllMocks();

    profile.set({ ...HR_PROFILE });

    api.getInvitations.mockReturnValue(
      of(listResponse()),
    );

    api.issue.mockReturnValue(
      of(result(INVITATION)),
    );

    api.reissue.mockReturnValue(
      of(result({
        ...INVITATION,
        invitationId: 'invitation-2',
        reissuedFromInvitationId: INVITATION.invitationId,
      })),
    );

    api.revoke.mockReturnValue(
      of(result({
        ...INVITATION,
        status: 'Revoked',
      }, false)),
    );

    accountsApi.getAccount.mockReturnValue(
      throwError(() => ({ status: 404 })),
    );

    await TestBed.configureTestingModule({
      imports: [Invitations],
      providers: [
        {
          provide: InvitationsApiService,
          useValue: api,
        },
        {
          provide: AccountsApiService,
          useValue: accountsApi,
        },
        {
          provide: AuthService,
          useValue: { profile },
        },
      ],
    }).compileComponents();
  });

  it('creates the invitations component', () => {
    create();
    expect(component).toBeTruthy();
  });

  it('loads the first page automatically', () => {
    create();

    expect(api.getInvitations).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
    });
  });

  it('renders server invitation records', () => {
    create();

    expect(fixture.nativeElement.textContent)
      .toContain(INVITATION.email);

    expect(component.totalCount()).toBe(1);
  });

  it('uses trimmed search and selected filters', () => {
    create();

    component.search = ' employee ';
    component.role = 'Employee';
    component.status = 'Pending';
    component.load();

    expect(api.getInvitations)
      .toHaveBeenLastCalledWith({
        search: 'employee',
        role: 'Employee',
        status: 'Pending',
        page: 1,
        pageSize: 20,
      });
  });

  it('rejects excessive search length', () => {
    create();

    component.search = 'x'.repeat(257);
    component.load();

    expect(component.error()).toContain('256');
    expect(api.getInvitations).toHaveBeenCalledTimes(1);
  });

  it('clears all filters', () => {
    create();

    component.search = 'employee';
    component.role = 'Employee';
    component.status = 'Pending';
    component.clearFilters();

    expect(component.search).toBe('');
    expect(component.role).toBe('');
    expect(component.status).toBe('');

    expect(api.getInvitations)
      .toHaveBeenLastCalledWith({
        page: 1,
        pageSize: 20,
      });
  });

  it('preserves applied filters during pagination', () => {
    api.getInvitations.mockReturnValue(
      of(listResponse([INVITATION], 45)),
    );

    create();

    component.search = 'employee';
    component.load();

    component.search = 'unsubmitted change';
    component.goToPage(2);

    expect(api.getInvitations)
      .toHaveBeenLastCalledWith({
        search: 'employee',
        page: 2,
        pageSize: 20,
      });
  });

  it('rejects invalid page numbers', () => {
    create();

    component.goToPage(0);
    component.goToPage(100);
    component.goToPage(1.5);

    expect(api.getInvitations).toHaveBeenCalledTimes(1);
  });

  it('renders an empty list safely', () => {
    api.getInvitations.mockReturnValue(
      of(listResponse([])),
    );

    create();

    expect(component.invitations()).toEqual([]);
    expect(fixture.nativeElement.textContent)
      .toContain('No invitations found');
  });

  it('handles forbidden list requests', () => {
    api.getInvitations.mockReturnValue(
      throwError(() => ({ status: 403 })),
    );

    create();

    expect(component.error()).toContain('permission');
    expect(component.loading()).toBe(false);
  });

  it('retries a failed list request', () => {
    api.getInvitations.mockReturnValueOnce(
      throwError(() => ({ status: 0 })),
    );

    create();

    component.retry();

    expect(component.error()).toBe('');
    expect(component.invitations()).toHaveLength(1);
  });

  it('rejects malformed list responses', () => {
    api.getInvitations.mockReturnValue(
      of({ items: null, totalCount: -1 }),
    );

    create();

    expect(component.error()).toContain('Unexpected');
  });

  it('prevents duplicate list requests', () => {
    const pending = new Subject<unknown>();

    api.getInvitations.mockReturnValue(pending);

    create();

    component.load();
    component.retry();

    expect(api.getInvitations).toHaveBeenCalledTimes(1);

    pending.next(listResponse());
    pending.complete();
  });

  it('opens and closes invitation details', () => {
    create();

    component.openInvitation(INVITATION.invitationId);

    expect(component.selectedInvitation())
      .toEqual(INVITATION);

    component.closeInvitation();

    expect(component.selectedInvitation()).toBeNull();
  });

  it('does not invent details for an unknown invitation', () => {
    create();

    component.openInvitation('unknown-id');

    expect(component.selectedInvitation()).toBeNull();
  });

  it('limits ordinary HR to Candidate and Employee roles', () => {
    create();

    expect(component.allowedRoles()).toEqual([
      'Candidate',
      'Employee',
    ]);
  });

  it('allows elevated roles only after privilege verification', () => {
    accountsApi.getAccount.mockReturnValue(
      of(privilegedAccount()),
    );

    create();

    expect(accountsApi.getAccount)
      .toHaveBeenCalledWith(HR_ID);

    expect(component.allowedRoles()).toEqual([
      'Candidate',
      'Employee',
      'HRManager',
      'CEO',
    ]);
  });

  it('rejects privilege belonging to a different account', () => {
    accountsApi.getAccount.mockReturnValue(
      of({
        ...privilegedAccount(),
        accountId: 'different-id',
      }),
    );

    create();

    expect(component.canManageRole('CEO')).toBe(false);
  });

  it('does not transfer privilege to a changed session', () => {
    accountsApi.getAccount.mockReturnValue(
      of(privilegedAccount()),
    );

    create();

    profile.set({
      ...HR_PROFILE,
      userId: 'different-hr-id',
    });

    expect(component.canManageRole('CEO')).toBe(false);
  });

  it('denies invitation actions for non-HR users', () => {
    profile.set({
      ...HR_PROFILE,
      role: 'Employee',
    });

    create();

    component.beginIssue();

    expect(component.allowedRoles()).toEqual([]);
    expect(component.action()).toBeNull();
  });

  it('denies actions for inactive HR accounts', () => {
    profile.set({
      ...HR_PROFILE,
      isActive: false,
    });

    create();

    expect(component.allowedRoles()).toEqual([]);
  });

  it('denies actions for unverified HR accounts', () => {
    profile.set({
      ...HR_PROFILE,
      emailConfirmed: false,
    });

    create();

    expect(component.allowedRoles()).toEqual([]);
  });

  it('prevents reissue and revoke for accepted invitations', () => {
    create();

    const accepted: InvitationResponse = {
      ...INVITATION,
      status: 'Accepted',
    };

    expect(component.canReissue(accepted)).toBe(false);
    expect(component.canRevoke(accepted)).toBe(false);
  });

  it('allows reissue but not revoke for revoked invitations', () => {
    create();

    const revoked: InvitationResponse = {
      ...INVITATION,
      status: 'Revoked',
    };

    expect(component.canReissue(revoked)).toBe(true);
    expect(component.canRevoke(revoked)).toBe(false);
  });

  it('allows permitted actions for expired invitations', () => {
    create();

    const expired: InvitationResponse = {
      ...INVITATION,
      status: 'Expired',
    };

    expect(component.canReissue(expired)).toBe(true);
    expect(component.canRevoke(expired)).toBe(true);
  });

  it('rejects an invalid issue email', () => {
    create();
    prepareIssue();

    component.issueEmail = 'invalid-email';
    component.submitAction();

    expect(api.issue).not.toHaveBeenCalled();
    expect(component.actionError()).toContain('email');
  });

  it('rejects an unauthorized invitation role', () => {
    create();
    prepareIssue();

    component.issueRole = 'CEO';
    component.submitAction();

    expect(api.issue).not.toHaveBeenCalled();
    expect(component.actionError()).toContain('permitted');
  });

  it('issues an invitation using the exact request fields', () => {
    create();
    prepareIssue();

    component.submitAction();

    expect(api.issue).toHaveBeenCalledWith({
      email: 'employee@example.test',
      role: 'Employee',
    });

    expect(component.actionSuccess()).toContain(
      'Invitation created successfully.',
    );

    expect(component.actionSuccess()).toContain(
      'Delivery is not confirmed.',
    );

    expect(component.action()).toBeNull();
    expect(api.getInvitations).toHaveBeenCalledTimes(2);
  });

  it('does not claim email delivery when queueing is unconfirmed', () => {
    api.issue.mockReturnValue(
      of(result(INVITATION, false)),
    );

    create();
    prepareIssue();
    component.submitAction();

    expect(component.actionSuccess()).toContain(
      'Email queueing has not been confirmed.',
    );
  });

  it('prevents duplicate invitation submissions', () => {
    const pending =
      new Subject<InvitationOperationResponse>();

    api.issue.mockReturnValue(pending);

    create();
    prepareIssue();

    component.submitAction();
    component.submitAction();

    expect(api.issue).toHaveBeenCalledTimes(1);
    expect(component.saving()).toBe(true);

    pending.next(result(INVITATION));
    pending.complete();

    expect(component.saving()).toBe(false);
  });

  it('requires a valid reissue reason', () => {
    create();

    component.openInvitation(INVITATION.invitationId);
    component.beginAction('reissue');

    component.reason = '  ';
    component.submitAction();

    expect(api.reissue).not.toHaveBeenCalled();
    expect(component.actionError()).toContain('reason');
  });

  it('reissues using the selected ID and trimmed reason', () => {
    create();

    component.openInvitation(INVITATION.invitationId);
    component.beginAction('reissue');

    component.reason = '  Replace expired link  ';
    component.submitAction();

    expect(api.reissue).toHaveBeenCalledWith(
      INVITATION.invitationId,
      { reason: 'Replace expired link' },
    );

    expect(component.actionSuccess())
      .toContain('Invitation reissued successfully.');
  });

  it('rejects a reissue response with the wrong original ID', () => {
    api.reissue.mockReturnValue(
      of(result({
        ...INVITATION,
        invitationId: 'replacement-id',
        reissuedFromInvitationId: 'wrong-id',
      })),
    );

    create();

    component.openInvitation(INVITATION.invitationId);
    component.beginAction('reissue');
    component.reason = 'Replace invitation';
    component.submitAction();

    expect(component.actionSuccess()).toBe('');
    expect(component.refreshRequired()).toBe(true);
  });

  it('revokes using the selected ID and mandatory reason', () => {
    create();

    component.openInvitation(INVITATION.invitationId);
    component.beginAction('revoke');

    component.reason = 'Invitation no longer needed';
    component.submitAction();

    expect(api.revoke).toHaveBeenCalledWith(
      INVITATION.invitationId,
      { reason: 'Invitation no longer needed' },
    );

    expect(component.actionSuccess())
      .toContain('Invitation revoked successfully.');
  });

  it('rejects reasons longer than 500 characters', () => {
    create();

    component.openInvitation(INVITATION.invitationId);
    component.beginAction('revoke');

    component.reason = 'x'.repeat(501);
    component.submitAction();

    expect(api.revoke).not.toHaveBeenCalled();
  });

  it('cancels an action without making a mutation', () => {
    create();
    prepareIssue();

    component.cancelAction();
    component.submitAction();

    expect(component.action()).toBeNull();
    expect(api.issue).not.toHaveBeenCalled();
  });

  it('rejects a successful response for the wrong email', () => {
    api.issue.mockReturnValue(
      of(result({
        ...INVITATION,
        email: 'different@example.test',
      })),
    );

    create();
    prepareIssue();
    component.submitAction();

    expect(component.actionSuccess()).toBe('');
    expect(component.refreshRequired()).toBe(true);
  });

  it('does not report success when the server rejects a mutation', () => {
    api.issue.mockReturnValue(
      of({
        success: false,
        invitation: null,
      }),
    );

    create();
    prepareIssue();
    component.submitAction();

    expect(component.actionSuccess()).toBe('');
    expect(component.refreshRequired()).toBe(true);
  });

  it('requires refresh after a conflict before another mutation', () => {
    api.issue.mockReturnValue(
      throwError(() => ({ status: 409 })),
    );

    create();
    prepareIssue();
    component.submitAction();

    expect(component.actionError()).toContain('conflict');
    expect(component.refreshRequired()).toBe(true);

    component.beginIssue();

    expect(component.action()).toBeNull();

    component.refreshList();

    expect(component.refreshRequired()).toBe(false);

    component.beginIssue();

    expect(component.action()).toBe('issue');
  });

  it('handles forbidden mutations without claiming success', () => {
    api.issue.mockReturnValue(
      throwError(() => ({ status: 403 })),
    );

    create();
    prepareIssue();
    component.submitAction();

    expect(component.actionError()).toContain('permission');
    expect(component.actionSuccess()).toBe('');
    expect(component.saving()).toBe(false);
  });
});
