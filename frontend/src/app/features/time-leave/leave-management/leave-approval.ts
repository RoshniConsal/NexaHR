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

import {
  LeaveManagementApiService,
} from './leave-management-api.service';

import type {
  LeaveStatus,
  LeaveDecision,
  LeaveDecisionRequest,
  LeaveRequestSummary,
  LeaveRequestDetail,
  LeaveApprovalImpact,
  LeaveCancellationDetail,
} from './leave-management.models';

import {
  canDecideLeave,
  canDecideLeaveCancellation,
  validLeaveDecision,
} from './leave-management.validation';

@Component({
  selector: 'app-leave-approval',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './leave-approval.html',
  styleUrl: './leave-approval.scss',
})
export class LeaveApproval {
  private readonly auth = inject(AuthService);
  private readonly identity = inject(AttendanceIdentityService);
  private readonly api = inject(LeaveManagementApiService);

  readonly role = computed(() => {
    const p = this.auth.profile();
    return p?.isActive && p.emailConfirmed ? p.role : '';
  });

  readonly authorized = computed(() =>
    this.role() === 'HRManager' || this.role() === 'CEO'
  );

  readonly actor = signal('');
  readonly loadedRole = signal('');
  readonly ownEmployeeId = signal<string | null>(null);

  readonly currentSession = computed(() =>
    this.authorized()
    && !!this.actor()
    && this.actor() === this.auth.profile()?.userId
    && this.loadedRole() === this.role()
  );

  readonly rows = signal<LeaveRequestSummary[]>([]);
  readonly detail = signal<LeaveRequestDetail | null>(null);
  readonly impact = signal<LeaveApprovalImpact | null>(null);
  readonly cancellation = signal<LeaveCancellationDetail | null>(null);

  readonly status = signal<LeaveStatus | ''>('');
  readonly page = signal(1);
  readonly pageSize = 20;
  readonly total = signal(0);

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  readonly choice = signal<LeaveDecision | null>(null);
  readonly target = signal<'leave' | 'cancellation'>('leave');
  readonly comment = signal('');

  readonly busy = computed(() =>
    this.loading() || this.saving()
  );

  readonly leaveDecisionAllowed = computed(() => {
    const request = this.detail()?.request;

    return this.currentSession()
      && !!request
      && canDecideLeave(
        this.role(),
        'Inbox',
        request,
        this.ownEmployeeId(),
      );
  });

  readonly cancellationDecisionAllowed = computed(() => {
    const item = this.cancellation();

    return this.currentSession()
      && !!item
      && canDecideLeaveCancellation(
        this.role(),
        'Inbox',
        item.leaveRequest,
        item.cancellation,
        this.ownEmployeeId(),
      );
  });

  readonly approvalReady = computed(() => {
    const request = this.detail()?.request;
    const impact = this.impact();

    return this.leaveDecisionAllowed()
      && !!request
      && !!impact
      && impact.leaveRequestId === request.id
      && impact.rowVersion === request.rowVersion
      && impact.canApprove === true;
  });

  readonly cancellationApprovalReady = computed(() =>
    this.cancellationDecisionAllowed()
    && this.cancellation()?.restorationPreview?.canApprove === true
  );

  constructor() {
    void this.initialize();
  }

  private current(userId: string): boolean {
    return this.currentSession() && this.actor() === userId;
  }

  private visible(request: LeaveRequestSummary): boolean {
    return request.employeeId !== this.ownEmployeeId()
      && (
        (
          this.role() === 'HRManager'
          && request.requesterRole === 'Employee'
          && request.requiredApproverRole === 'HRManager'
        )
        || (
          this.role() === 'CEO'
          && request.requesterRole === 'HRManager'
          && request.requiredApproverRole === 'CEO'
        )
      );
  }

  private message(error: unknown): string {
    const e = error as {
      status?: number;
      error?: { message?: string };
    };

    if (e?.status === 409) {
      return 'The record changed. Refresh and review the latest version.';
    }

    return typeof e?.error?.message === 'string'
      ? e.error.message
      : 'Unable to complete the operation.';
  }

  private clearSelection(): void {
    this.detail.set(null);
    this.impact.set(null);
    this.cancellation.set(null);
    this.choice.set(null);
    this.comment.set('');
  }

  async initialize(): Promise<void> {
    if (this.busy() || !this.authorized()) return;

    const userId = this.auth.profile()?.userId;
    if (!userId) return;

    this.actor.set(userId);
    this.loadedRole.set(this.role());
    this.ownEmployeeId.set(null);
    this.rows.set([]);
    this.total.set(0);
    this.clearSelection();
    this.error.set('');
    this.notice.set('');
    this.loading.set(true);

    try {
      if (this.role() === 'HRManager') {
        const employee = await this.identity.resolve(userId);

        if (!this.current(userId)) return;

        this.ownEmployeeId.set(employee?.id ?? null);
      }

      await this.fetchRows(userId, 1);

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
    if (!this.current(userId)) return;

    this.rows.set([]);
    this.total.set(0);

    const result = await firstValueFrom(
      this.api.getRequests({
        scope: 'Inbox',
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
      || result.items.some(row => !this.visible(row))
    ) {
      throw new Error('Unexpected approval inbox response');
    }

    this.rows.set(result.items);
    this.total.set(result.totalCount);
    this.page.set(page);
  }

  async load(page = 1): Promise<void> {
    if (this.busy() || !this.currentSession()) return;

    const userId = this.actor();

    this.loading.set(true);
    this.error.set('');
    this.clearSelection();

    try {
      await this.fetchRows(userId, page);
    } catch (error) {
      if (this.current(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.loading.set(false);
    }
  }

  async openDetail(id: string): Promise<void> {
    if (this.busy() || !this.currentSession()) return;
    if (!this.rows().some(row => row.id === id)) return;

    const userId = this.actor();

    this.clearSelection();
    this.loading.set(true);
    this.error.set('');

    try {
      const result = await firstValueFrom(
        this.api.getRequest(id),
      );

      if (!this.current(userId)) return;

      if (
        result.request.id !== id
        || !this.visible(result.request)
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

  async calculateImpact(): Promise<void> {
    if (this.busy() || !this.leaveDecisionAllowed()) return;

    const request = this.detail()!.request;
    const userId = this.actor();

    this.impact.set(null);
    this.choice.set(null);
    this.loading.set(true);
    this.error.set('');

    try {
      const result = await firstValueFrom(
        this.api.getApprovalImpact(request.id),
      );

      if (!this.current(userId)) return;

      if (
        result.leaveRequestId !== request.id
        || result.rowVersion !== request.rowVersion
        || result.currentCalculation.employeeId !== request.employeeId
        || result.currentCalculation.leaveTypeId !== request.leaveTypeId
        || result.currentCalculation.startDate !== request.startDate
        || result.currentCalculation.endDate !== request.endDate
        || typeof result.canApprove !== 'boolean'
      ) {
        throw new Error('Approval impact changed');
      }

      this.impact.set(result);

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

    this.cancellation.set(null);
    this.choice.set(null);
    this.loading.set(true);
    this.error.set('');

    try {
      const result = await firstValueFrom(
        this.api.getCancellation(id),
      );

      if (!this.current(userId)) return;

      if (
        result.cancellation.id !== id
        || result.cancellation.leaveRequestId !== request.id
        || result.leaveRequest.id !== request.id
        || !this.visible(result.leaveRequest)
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

  choose(
    target: 'leave' | 'cancellation',
    decision: LeaveDecision,
  ): void {
    if (this.busy() || !this.currentSession()) return;

    if (target === 'leave') {
      if (!this.leaveDecisionAllowed()) return;

      if (
        decision === 'Approved'
        && !this.approvalReady()
      ) return;
    } else {
      if (!this.cancellationDecisionAllowed()) return;

      if (
        decision === 'Approved'
        && !this.cancellationApprovalReady()
      ) return;
    }

    this.target.set(target);
    this.choice.set(decision);
    this.comment.set('');
    this.error.set('');
  }

  async confirmDecision(): Promise<void> {
    const decision = this.choice();
    const target = this.target();
    const request = this.detail()?.request;
    const cancellation = this.cancellation();

    if (
      this.busy()
      || !this.currentSession()
      || !decision
      || !request
    ) return;

    if (target === 'leave') {
      if (!this.leaveDecisionAllowed()) return;
      if (decision === 'Approved' && !this.approvalReady()) return;
    } else {
      if (!cancellation || !this.cancellationDecisionAllowed()) return;
      if (decision === 'Approved' && !this.cancellationApprovalReady()) return;
    }

    const body: LeaveDecisionRequest = {
      decision,
      comment: this.comment().trim() || null,
      rowVersion: target === 'leave'
        ? request.rowVersion
        : cancellation!.cancellation.rowVersion,
      idempotencyKey: crypto.randomUUID(),
    };

    if (!validLeaveDecision(body)) {
      this.error.set(
        'A valid decision is required. Rejection requires a comment.',
      );
      return;
    }

    const userId = this.actor();

    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.choice.set(null);

    try {
      if (target === 'leave') {
        const result = await firstValueFrom(
          this.api.decideRequest(request.id, body),
        );

        if (!this.current(userId)) return;

        if (
          result.request.id !== request.id
          || result.request.status !== decision
          || !this.visible(result.request)
        ) {
          throw new Error('Unexpected decision response');
        }

        this.detail.set(result);
        this.impact.set(null);

      } else {
        const id = cancellation!.cancellation.id;

        const result = await firstValueFrom(
          this.api.decideCancellation(id, body),
        );

        if (!this.current(userId)) return;

        if (
          result.cancellation.id !== id
          || result.cancellation.status !== decision
          || result.leaveRequest.id !== request.id
          || result.cancellation.leaveRequestId !== request.id
          || !this.visible(result.leaveRequest)
        ) {
          throw new Error('Unexpected cancellation decision');
        }

        this.cancellation.set(result);
        this.detail.set(null);
        this.impact.set(null);
      }

      this.comment.set('');
      this.notice.set(
        `${target === 'leave' ? 'Leave request' : 'Cancellation request'} ${decision.toLowerCase()}.`,
      );

      await this.fetchRows(userId, 1);

    } catch (error) {
      if (this.current(userId)) {
        this.clearSelection();

        this.error.set(
          `${this.message(error)} Refresh the inbox before attempting another decision.`,
        );
      }
    } finally {
      this.saving.set(false);
    }
  }
}
