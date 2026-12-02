import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

import {
  Component,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';

import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import {
  APP_ROLES,
} from '../../../../core/auth/auth.models';

import {
  AuthService,
} from '../../../../core/auth/auth.service';

import {
  NotificationApiService,
} from '../../services/notification-api.service';

import type {
  NotificationListResponse,
  NotificationResponse,
  NotificationQuery,
} from '../../models/notification.models';

@Component({
  selector: 'app-notifications',
  imports: [DatePipe, FormsModule],
  templateUrl: './notifications.html',
  styleUrl: './notifications.scss',
})
export class Notifications {
  private readonly api = inject(NotificationApiService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly notifications = signal<NotificationResponse[]>([]);
  readonly selected = signal<NotificationResponse | null>(null);

  readonly loading = signal(false);
  readonly detailLoading = signal(false);

  readonly saving = signal(false);
  readonly confirmAll = signal(false);
  readonly actionError = signal('');
  readonly actionSuccess = signal('');
  readonly refreshRequired = signal(false);

  readonly error = signal('');
  readonly detailError = signal('');

  readonly unreadCount = signal<number | null>(null);
  readonly totalCount = signal(0);
  readonly page = signal(1);

  readonly pageSize = 20;

  unreadOnly = false;
  typeFilter = '';

  private appliedUnreadOnly = false;
  private appliedType = '';

  private sessionKey: string | null = null;
  private listGeneration = 0;
  private detailGeneration = 0;
  private actionGeneration = 0;

  constructor() {
    effect(() => {
      const key = this.currentSessionKey();

      untracked(() => {
        if (key === this.sessionKey) {
          return;
        }

        this.sessionKey = key;

        this.clearSessionData();

        if (key) {
          this.fetchPage(1);
        }
      });
    });
  }

  private currentSessionKey(): string | null {
    const profile = this.auth.profile();

    if (
      !profile ||
      !profile.isActive ||
      !profile.emailConfirmed ||
      !APP_ROLES.includes(profile.role) ||
      !profile.userId
    ) {
      return null;
    }

    return `${profile.userId}:${profile.role}`;
  }

  private sameSession(key: string): boolean {
    return (
      this.sessionKey === key &&
      this.currentSessionKey() === key
    );
  }

  private clearSessionData(): void {
    this.listGeneration++;
    this.detailGeneration++;
    this.actionGeneration++;

    this.saving.set(false);
    this.confirmAll.set(false);
    this.actionError.set('');
    this.actionSuccess.set('');
    this.refreshRequired.set(false);

    this.notifications.set([]);
    this.selected.set(null);
    this.unreadCount.set(null);
    this.totalCount.set(0);
    this.page.set(1);

    this.loading.set(false);
    this.detailLoading.set(false);

    this.error.set('');
    this.detailError.set('');

    this.unreadOnly = false;
    this.typeFilter = '';

    this.appliedUnreadOnly = false;
    this.appliedType = '';
  }

  canView(): boolean {
    const key = this.currentSessionKey();

    return key !== null && key === this.sessionKey;
  }

  load(): void {
    if (!this.canView() || this.loading() || this.saving()) {
      return;
    }

    const type = this.typeFilter.trim();

    if (type.length > 100) {
      this.error.set(
        'Notification type is too long.',
      );

      return;
    }

    this.appliedUnreadOnly = this.unreadOnly;
    this.appliedType = type;

    this.fetchPage(1);
  }

  retry(): void {
    if (!this.canView() || this.loading() || this.saving()) {
      return;
    }

    this.fetchPage(this.page());
  }

  setUnreadOnly(value: boolean): void {
    if (!this.canView() || this.loading() || this.saving()) {
      return;
    }

    this.unreadOnly = value;

    this.load();
  }

  clearFilters(): void {
    if (!this.canView() || this.loading() || this.saving()) {
      return;
    }

    this.unreadOnly = false;
    this.typeFilter = '';

    this.load();
  }

  totalPages(): number {
    return Math.max(
      1,
      Math.ceil(this.totalCount() / this.pageSize),
    );
  }

  goToPage(value: number): void {
    if (
      !this.canView() ||
      this.loading() ||
      this.saving() ||
      !Number.isInteger(value) ||
      value < 1 ||
      value > this.totalPages() ||
      value > 100000 ||
      value === this.page()
    ) {
      return;
    }

    this.fetchPage(value);
  }

  private fetchPage(value: number): void {
    const key = this.currentSessionKey();

    if (
      !key ||
      !this.sameSession(key) ||
      this.loading() ||
      this.saving()
    ) {
      return;
    }

    const generation = ++this.listGeneration;

    this.closeDetails();
    this.confirmAll.set(false);

    this.notifications.set([]);
    this.unreadCount.set(null);
    this.totalCount.set(0);

    this.page.set(value);
    this.error.set('');
    this.loading.set(true);

    const query: NotificationQuery = {
      unreadOnly: this.appliedUnreadOnly,
      page: value,
      pageSize: this.pageSize,
    };

    if (this.appliedType) {
      query.type = this.appliedType;
    }

    this.api.getNotifications(query)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (
            generation === this.listGeneration &&
            this.sameSession(key)
          ) {
            this.loading.set(false);
          }
        }),
      )
      .subscribe({
        next: response => {
          if (
            generation !== this.listGeneration ||
            !this.sameSession(key)
          ) {
            return;
          }

          if (!this.validList(response, value)) {
            this.error.set(
              'Invalid notification response. Please retry.',
            );

            return;
          }

          this.notifications.set(response.items);
          this.totalCount.set(response.totalCount);
          this.unreadCount.set(response.unreadCount);
          this.refreshRequired.set(false);
        },
        error: error => {
          if (
            generation !== this.listGeneration ||
            !this.sameSession(key)
          ) {
            return;
          }

          this.error.set(this.requestError(error));
        },
      });
  }

  openDetails(notificationId: string): void {
    const key = this.currentSessionKey();

    if (
      !key ||
      !this.sameSession(key) ||
      this.loading() ||
      this.detailLoading() ||
      this.saving() ||
      this.confirmAll() ||
      !this.validId(notificationId) ||
      !this.notifications().some(
        item => item.notificationId === notificationId,
      )
    ) {
      return;
    }

    const generation = ++this.detailGeneration;

    this.selected.set(null);
    this.detailError.set('');
    this.detailLoading.set(true);

    this.api.getNotification(notificationId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (
            generation === this.detailGeneration &&
            this.sameSession(key)
          ) {
            this.detailLoading.set(false);
          }
        }),
      )
      .subscribe({
        next: response => {
          if (
            generation !== this.detailGeneration ||
            !this.sameSession(key)
          ) {
            return;
          }

          const item = response?.notification;

          if (
            response?.success !== true ||
            !item ||
            !this.validNotification(item) ||
            item.notificationId !== notificationId
          ) {
            this.detailError.set(
              'Notification details could not be confirmed.',
            );

            return;
          }

          this.selected.set(item);
        },
        error: error => {
          if (
            generation !== this.detailGeneration ||
            !this.sameSession(key)
          ) {
            return;
          }

          this.detailError.set(
            this.requestError(error),
          );
        },
      });
  }

  closeDetails(): void {
    if (this.saving()) {
      return;
    }

    this.detailGeneration++;

    this.selected.set(null);
    this.detailLoading.set(false);
    this.detailError.set('');
  }

  private canWrite(): boolean {
    return (
      this.canView() &&
      !this.loading() &&
      !this.detailLoading() &&
      !this.saving() &&
      !this.refreshRequired() &&
      !this.error()
    );
  }

  canMarkSelectedAsRead(): boolean {
    const item = this.selected();

    return (
      this.canWrite() &&
      !this.confirmAll() &&
      item !== null &&
      !item.isRead &&
      this.validId(item.notificationId) &&
      this.notifications().some(
        row => row.notificationId === item.notificationId,
      )
    );
  }

  canMarkAllAsRead(): boolean {
    const count = this.unreadCount();

    return (
      this.canWrite() &&
      count !== null &&
      count > 0
    );
  }

  markSelectedAsRead(): void {
    const key = this.currentSessionKey();
    const item = this.selected();

    if (
      !key ||
      !item ||
      !this.canMarkSelectedAsRead()
    ) {
      return;
    }

    const id = item.notificationId;
    const generation = ++this.actionGeneration;

    this.actionError.set('');
    this.actionSuccess.set('');
    this.saving.set(true);

    this.api.markAsRead(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.isCurrentAction(key, generation)) {
            this.saving.set(false);
          }
        }),
      )
      .subscribe({
        next: response => {
          if (!this.isCurrentAction(key, generation)) {
            return;
          }

          const updated = response?.notification;

          if (
            response?.success !== true ||
            !updated ||
            !this.validNotification(updated) ||
            updated.notificationId !== id ||
            !updated.isRead ||
            !Number.isSafeInteger(response.updatedCount) ||
            response.updatedCount < 0 ||
            response.updatedCount > 1
          ) {
            this.failReadAction(
              'The read status could not be confirmed. Refresh before retrying.',
            );

            return;
          }

          this.finishReadAction(
            'Notification marked as read.',
          );
        },
        error: error => {
          if (this.isCurrentAction(key, generation)) {
            this.failReadAction(
              this.readActionError(error),
            );
          }
        },
      });
  }

  requestMarkAllAsRead(): void {
    if (
      !this.canMarkAllAsRead() ||
      this.confirmAll()
    ) {
      return;
    }

    this.actionError.set('');
    this.actionSuccess.set('');
    this.confirmAll.set(true);
  }

  cancelMarkAllAsRead(): void {
    if (!this.saving()) {
      this.confirmAll.set(false);
    }
  }

  confirmMarkAllAsRead(): void {
    const key = this.currentSessionKey();

    if (
      !key ||
      !this.confirmAll() ||
      !this.canMarkAllAsRead()
    ) {
      return;
    }

    const generation = ++this.actionGeneration;

    this.confirmAll.set(false);
    this.actionError.set('');
    this.actionSuccess.set('');
    this.saving.set(true);

    this.api.markAllAsRead()
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (this.isCurrentAction(key, generation)) {
            this.saving.set(false);
          }
        }),
      )
      .subscribe({
        next: response => {
          if (!this.isCurrentAction(key, generation)) {
            return;
          }

          if (
            response?.success !== true ||
            response.notification !== null ||
            !Number.isSafeInteger(response.updatedCount) ||
            response.updatedCount < 0
          ) {
            this.failReadAction(
              'The update could not be confirmed. Refresh before retrying.',
            );

            return;
          }

          this.finishReadAction(
            'All notifications marked as read.',
          );
        },
        error: error => {
          if (this.isCurrentAction(key, generation)) {
            this.failReadAction(
              this.readActionError(error),
            );
          }
        },
      });
  }

  private isCurrentAction(
    key: string,
    generation: number,
  ): boolean {
    return (
      this.sameSession(key) &&
      generation === this.actionGeneration
    );
  }

  private finishReadAction(message: string): void {
    this.saving.set(false);
    this.confirmAll.set(false);
    this.actionError.set('');
    this.actionSuccess.set(message);

    // Never calculate unread totals from local rows.
    // Reload the first page using the applied filters.
    this.refreshRequired.set(true);
    this.fetchPage(1);
  }

  private failReadAction(message: string): void {
    this.actionSuccess.set('');
    this.actionError.set(message);
    this.confirmAll.set(false);
    this.refreshRequired.set(true);

    // The server may have processed a failed request.
    // Require a fresh GET before another mutation.
    this.unreadCount.set(null);
  }

  private readActionError(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return 'Unable to confirm the update. Refresh before retrying.';
    }

    switch (error.status) {
      case 0:
        return 'Connection lost. Refresh to confirm the read status.';
      case 401:
        return 'Your session has expired. Please sign in again.';
      case 403:
        return 'You do not have permission to update this notification.';
      case 404:
        return 'The notification is no longer available. Refresh the list.';
      case 429:
        return 'Too many requests. Refresh and try again shortly.';
      default:
        return 'Unable to confirm the update. Refresh before retrying.';
    }
  }

  private validList(
    response: NotificationListResponse,
    expectedPage: number,
  ): boolean {
    if (
      !response ||
      !Array.isArray(response.items) ||
      response.page !== expectedPage ||
      response.pageSize !== this.pageSize ||
      !Number.isSafeInteger(response.totalCount) ||
      response.totalCount < 0 ||
      !Number.isSafeInteger(response.unreadCount) ||
      response.unreadCount < 0 ||
      response.items.length > this.pageSize ||
      response.items.length > response.totalCount
    ) {
      return false;
    }

    if (!response.items.every(
      item => this.validNotification(item),
    )) {
      return false;
    }

    const ids = new Set(
      response.items.map(item => item.notificationId),
    );

    if (ids.size !== response.items.length) {
      return false;
    }

    if (
      this.appliedUnreadOnly &&
      response.items.some(item => item.isRead)
    ) {
      return false;
    }

    return true;
  }

  private validId(value: unknown): boolean {
    return (
      typeof value === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        .test(value)
    );
  }

  private validDate(value: unknown): boolean {
    return (
      typeof value === 'string' &&
      value.trim().length > 0 &&
      Number.isFinite(Date.parse(value))
    );
  }

  private validNotification(
    item: NotificationResponse,
  ): boolean {
    if (
      !item ||
      !this.validId(item.notificationId) ||
      typeof item.type !== 'string' ||
      typeof item.title !== 'string' ||
      typeof item.message !== 'string' ||
      typeof item.isRead !== 'boolean' ||
      !this.validDate(item.createdAtUtc) ||
      (
        item.deepLink !== null &&
        typeof item.deepLink !== 'string'
      )
    ) {
      return false;
    }

    return item.isRead
      ? this.validDate(item.readAtUtc)
      : item.readAtUtc === null;
  }

  private requestError(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return 'Unable to load notifications. Please retry.';
    }

    switch (error.status) {
      case 0:
        return 'Unable to connect. Check your connection and retry.';
      case 400:
        return 'The notification request is invalid.';
      case 401:
        return 'Your session has expired. Please sign in again.';
      case 403:
        return 'You do not have access to these notifications.';
      case 404:
        return 'This notification is no longer available.';
      case 429:
        return 'Too many requests. Please try again shortly.';
      default:
        return 'Unable to load notifications. Please retry.';
    }
  }
}
