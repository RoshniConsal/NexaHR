import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { AccountsApiService } from '../../services/accounts-api.service';
import type { InvitationOperationResponse } from '../../models/invitations.models';

import { InvitationsApiService } from '../../services/invitations-api.service';

import {
  INVITATION_STATUSES,
  type InvitationResponse,
  type InvitationQuery,
  type InvitationStatus,
} from '../../models/invitations.models';

import type {
  AppRole,
} from '../../../../core/auth/auth.models';

@Component({
  selector: 'app-invitations',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './invitations.html',
  styleUrl: './invitations.scss',
})
export class Invitations {
  private readonly api = inject(InvitationsApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly auth = inject(AuthService);
  private readonly accountsApi = inject(AccountsApiService);

  readonly privileged = signal(false);
  readonly privilegeLoading = signal(false);
  readonly saving = signal(false);
  readonly actionError = signal('');
  readonly actionSuccess = signal('');
  readonly refreshRequired = signal(false);

  readonly action = signal<
    'issue' | 'reissue' | 'revoke' | null
  >(null);

  private privilegedUserId: string | null = null;

  issueEmail = '';
  issueRole: AppRole | '' = '';
  reason = '';

  readonly invitations = signal<InvitationResponse[]>([]);
  readonly selectedInvitation =
    signal<InvitationResponse | null>(null);

  readonly loading = signal(false);
  readonly error = signal('');
  readonly totalCount = signal(0);
  readonly page = signal(1);
  readonly pageSize = 20;

  readonly statuses = INVITATION_STATUSES;

  search = '';
  role: AppRole | '' = '';
  status: InvitationStatus | '' = '';

  private appliedQuery: InvitationQuery = {};

  constructor() {
    this.load();
    this.loadPrivilege();
  }

  private loadPrivilege(): void {
    this.privileged.set(false);
    this.privilegedUserId = null;

    const profile = this.auth.profile();

    if (!this.isHrManager() || !profile) return;

    this.privilegeLoading.set(true);

    this.accountsApi.getAccount(profile.userId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.privilegeLoading.set(false)),
    ).subscribe({
      next: account => {
        const current = this.auth.profile();

        const verified =
          this.isHrManager() &&
          current?.userId === profile.userId &&
          account?.accountId === profile.userId &&
          account.role === 'HRManager' &&
          account.isActive === true &&
          account.emailConfirmed === true &&
          account.hasPrivilegedAccess === true;

        this.privileged.set(verified);
        this.privilegedUserId = verified
          ? profile.userId : null;
      },
      error: () => {
        this.privileged.set(false);
        this.privilegedUserId = null;
      },
    });
  }

  isHrManager(): boolean {
    const profile = this.auth.profile();

    return !!profile &&
      profile.role === 'HRManager' &&
      profile.isActive === true &&
      profile.emailConfirmed === true;
  }

  allowedRoles(): AppRole[] {
    if (!this.isHrManager()) return [];

    const profile = this.auth.profile();

    if (
      this.privileged() &&
      this.privilegedUserId === profile?.userId
    ) {
      return ['Candidate', 'Employee', 'HRManager', 'CEO'];
    }

    return ['Candidate', 'Employee'];
  }

  canManageRole(role: AppRole): boolean {
    return this.allowedRoles().includes(role);
  }

  canReissue(invitation: InvitationResponse): boolean {
    return this.canManageRole(invitation.role) &&
      ['Pending', 'Expired', 'Revoked'].includes(
        invitation.status,
      );
  }

  canRevoke(invitation: InvitationResponse): boolean {
    return this.canManageRole(invitation.role) &&
      ['Pending', 'Expired'].includes(invitation.status);
  }

  beginIssue(): void {
    if (
      !this.isHrManager() ||
      this.saving() ||
      this.loading() ||
      this.refreshRequired()
    ) return;

    this.selectedInvitation.set(null);
    this.actionError.set('');
    this.actionSuccess.set('');
    this.issueEmail = '';
    this.issueRole = '';
    this.reason = '';
    this.action.set('issue');
  }

  beginAction(action: 'reissue' | 'revoke'): void {
    const invitation = this.selectedInvitation();

    if (
      !invitation ||
      this.saving() ||
      this.loading() ||
      this.refreshRequired()
    ) return;

    if (
      action === 'reissue'
        ? !this.canReissue(invitation)
        : !this.canRevoke(invitation)
    ) return;

    this.reason = '';
    this.actionError.set('');
    this.actionSuccess.set('');
    this.action.set(action);
  }

  cancelAction(): void {
    if (this.saving()) return;

    this.action.set(null);
    this.issueEmail = '';
    this.issueRole = '';
    this.reason = '';
    this.actionError.set('');
  }

  submitAction(): void {
    const action = this.action();

    if (
      !action ||
      !this.isHrManager() ||
      this.saving() ||
      this.loading() ||
      this.refreshRequired()
    ) return;

    this.actionError.set('');
    this.actionSuccess.set('');

    if (action === 'issue') {
      const email = this.issueEmail.trim();
      const role = this.issueRole;

      if (
        !email ||
        email.length > 256 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        this.actionError.set('Enter a valid email address.');
        return;
      }

      if (!role || !this.canManageRole(role)) {
        this.actionError.set('Select a permitted invitation role.');
        return;
      }

      this.saving.set(true);

      this.api.issue({ email, role }).pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      ).subscribe({
        next: response => this.completeAction(
          response, 'issue', email, role,
        ),
        error: err => this.failAction(err.status),
      });

      return;
    }

    const invitation = this.selectedInvitation();
    const reason = this.reason.trim();

    if (!invitation) return;

    if (
      action === 'reissue'
        ? !this.canReissue(invitation)
        : !this.canRevoke(invitation)
    ) return;

    if (reason.length < 3 || this.reason.length > 500) {
      this.actionError.set(
        'Enter a reason of 3 to 500 characters.',
      );
      return;
    }

    this.saving.set(true);

    const request = action === 'reissue'
      ? this.api.reissue(invitation.invitationId, { reason })
      : this.api.revoke(invitation.invitationId, { reason });

    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: response => this.completeAction(
        response,
        action,
        invitation.email,
        invitation.role,
        invitation.invitationId,
      ),
      error: err => this.failAction(err.status),
    });
  }

  private completeAction(
    response: InvitationOperationResponse,
    action: 'issue' | 'reissue' | 'revoke',
    email: string,
    role: AppRole,
    previousId?: string,
  ): void {
    const invitation = response?.invitation;

    const validIdentity =
      !!invitation &&
      invitation.email.toLowerCase() === email.toLowerCase() &&
      invitation.role === role &&
      !!invitation.invitationId;

    const validOperation =
      action === 'revoke'
        ? invitation?.invitationId === previousId &&
          invitation?.status === 'Revoked'
        : action === 'reissue'
          ? invitation?.invitationId !== previousId &&
            invitation?.reissuedFromInvitationId === previousId &&
            invitation?.status === 'Pending'
          : invitation?.status === 'Pending';

    if (
      !response?.success ||
      !validIdentity ||
      !validOperation
    ) {
      this.failAction(0);
      return;
    }

    this.action.set(null);
    this.issueEmail = '';
    this.issueRole = '';
    this.reason = '';
    this.refreshRequired.set(false);

    if (action === 'revoke') {
      this.actionSuccess.set('Invitation revoked successfully.');
    } else {
      const message = action === 'issue'
        ? 'Invitation created successfully.'
        : 'Invitation reissued successfully.';

      this.actionSuccess.set(
        message + (
          response.emailQueued === true
            ? ' Invitation email queued. Delivery is not confirmed.'
            : ' Email queueing has not been confirmed.'
        ),
      );
    }

    this.saving.set(false);
    this.fetchPage(1);
  }

  private failAction(status: number): void {
    this.action.set(null);
    this.issueEmail = '';
    this.issueRole = '';
    this.reason = '';
    this.refreshRequired.set(true);

    this.actionError.set(
      status === 403
        ? 'You do not have permission for this action.'
        : status === 401
          ? 'Please sign in again.'
          : status === 409
            ? 'Invitation conflict. Refresh the list before retrying.'
            : status === 400
              ? 'The invitation request was rejected. Refresh before retrying.'
              : status === 429
                ? 'Too many requests. Wait before refreshing.'
                : 'Unable to confirm the action. Refresh before retrying.',
    );
  }

  refreshList(): void {
    if (this.saving() || this.loading()) return;

    this.actionError.set('');
    this.actionSuccess.set('');
    this.action.set(null);
    this.loadPrivilege();
    this.fetchPage(1);
  }

  load(page = 1): void {
    if (this.loading() || this.saving()) return;

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 100000
    ) return;

    if (page === 1) {
      const search = this.search.trim();

      if (search.length > 256) {
        this.error.set(
          'Search must not exceed 256 characters.',
        );
        return;
      }

      this.appliedQuery = {
        ...(search ? { search } : {}),
        ...(this.role ? { role: this.role } : {}),
        ...(this.status ? { status: this.status } : {}),
      };
    }

    this.fetchPage(page);
  }

  private fetchPage(page: number): void {
    if (this.loading() || this.saving()) return;

    this.action.set(null);
    this.loading.set(true);
    this.error.set('');
    this.invitations.set([]);
    this.selectedInvitation.set(null);
    this.totalCount.set(0);
    this.page.set(page);

    const query: InvitationQuery = {
      ...this.appliedQuery,
      page,
      pageSize: this.pageSize,
    };

    this.api.getInvitations(query).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: response => {
        if (
          !response ||
          !Array.isArray(response.items) ||
          !Number.isInteger(response.totalCount) ||
          response.totalCount < 0
        ) {
          this.error.set(
            'Unexpected invitation response.',
          );
          return;
        }

        this.invitations.set(response.items);
        this.totalCount.set(response.totalCount);
        this.refreshRequired.set(false);
      },
      error: err => {
        this.error.set(
          err.status === 403
            ? 'You do not have permission to view invitations.'
            : err.status === 401
              ? 'Please sign in again.'
              : err.status === 0
                ? 'Unable to connect to the server.'
                : err.status === 429
                  ? 'Too many requests. Please try again later.'
                  : 'Unable to load invitations. Please try again.',
        );
      },
    });
  }

  retry(): void {
    this.fetchPage(this.page());
  }

  clearFilters(): void {
    if (this.loading() || this.saving()) return;

    this.search = '';
    this.role = '';
    this.status = '';

    this.load();
  }

  goToPage(page: number): void {
    if (
      this.loading() ||
      this.saving() ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > this.totalPages()
    ) return;

    this.fetchPage(page);
  }

  totalPages(): number {
    return Math.max(
      1,
      Math.ceil(this.totalCount() / this.pageSize),
    );
  }

  openInvitation(invitationId: string): void {
    if (this.loading() || this.saving()) return;

    const invitation = this.invitations().find(
      item => item.invitationId === invitationId,
    );

    this.action.set(null);
    this.reason = '';
    this.selectedInvitation.set(invitation ?? null);
  }

  closeInvitation(): void {
    if (this.saving()) return;

    this.action.set(null);
    this.reason = '';
    this.selectedInvitation.set(null);
  }

  roleLabel(role: AppRole): string {
    return role === 'HRManager' ? 'HR Manager' : role;
  }
}
