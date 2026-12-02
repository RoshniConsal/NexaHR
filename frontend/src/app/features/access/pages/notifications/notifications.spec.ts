import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Notifications } from './notifications';

import {
  AuthService,
} from '../../../../core/auth/auth.service';

import type {
  UserProfile,
} from '../../../../core/auth/auth.models';

import {
  NotificationApiService,
} from '../../services/notification-api.service';

import type {
  NotificationResponse,
  NotificationListResponse,
  NotificationOperationResponse,
} from '../../models/notification.models';

describe('Notifications', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const otherId = '22222222-2222-4222-8222-222222222222';

  const user: UserProfile = {
    userId: '33333333-3333-4333-8333-333333333333',
    fullName: 'Test User',
    email: 'user@example.test',
    phoneNumber: null,
    role: 'Employee',
    emailConfirmed: true,
    isActive: true,
  };

  const item: NotificationResponse = {
    notificationId: id,
    type: 'InterviewScheduled',
    title: 'Interview scheduled',
    message: 'Your interview has been scheduled.',
    deepLink: null,
    isRead: false,
    readAtUtc: null,
    createdAtUtc: '2026-12-02T08:00:00Z',
  };

  const readItem: NotificationResponse = {
    ...item,
    isRead: true,
    readAtUtc: '2026-12-02T09:00:00Z',
  };

  const list: NotificationListResponse = {
    items: [item],
    page: 1,
    pageSize: 20,
    totalCount: 1,
    unreadCount: 7,
  };

  const detail: NotificationOperationResponse = {
    success: true,
    code: 'success',
    message: 'Notification retrieved.',
    updatedCount: 0,
    notification: item,
  };

  const readResult: NotificationOperationResponse = {
    ...detail,
    notification: readItem,
    updatedCount: 1,
  };

  const allResult: NotificationOperationResponse = {
    ...detail,
    notification: null,
    updatedCount: 7,
  };

  let fixture: ComponentFixture<Notifications>;
  let component: Notifications;

  let profile: ReturnType<typeof signal<UserProfile | null>>;

  const api = {
    getNotifications: vi.fn(),
    getNotification: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
  };

  function fail(status: number) {
    return throwError(() =>
      new HttpErrorResponse({
        status,
        statusText: 'Request failed',
      }),
    );
  }

  function render(): void {
    fixture.detectChanges();
  }

  function open(): void {
    component.openDetails(id);
    render();
  }

  beforeEach(async () => {
    vi.resetAllMocks();

    profile = signal<UserProfile | null>(user);

    api.getNotifications.mockReturnValue(of(list));
    api.getNotification.mockReturnValue(of(detail));
    api.markAsRead.mockReturnValue(of(readResult));
    api.markAllAsRead.mockReturnValue(of(allResult));

    await TestBed.configureTestingModule({
      imports: [Notifications],
      providers: [
        {
          provide: AuthService,
          useValue: { profile },
        },
        {
          provide: NotificationApiService,
          useValue: api,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Notifications);
    component = fixture.componentInstance;

    render();
  });

  it('creates the notification component', () => {
    expect(component).toBeTruthy();
  });

  it('loads the first page automatically', () => {
    expect(api.getNotifications).toHaveBeenCalledWith({
      unreadOnly: false,
      page: 1,
      pageSize: 20,
    });
  });

  it('displays backend unread count independently', () => {
    expect(component.unreadCount()).toBe(7);
    expect(component.totalCount()).toBe(1);
  });

  it('renders notification title', () => {
    expect(fixture.nativeElement.textContent)
      .toContain(item.title);
  });

  it.each([
    'CEO',
    'HRManager',
    'Candidate',
    'Employee',
  ] as const)('allows an eligible %s', role => {
    profile.set({ ...user, role });
    render();

    expect(component.canView()).toBe(true);
  });

  it('clears notification data on logout', () => {
    profile.set(null);
    render();

    expect(component.canView()).toBe(false);
    expect(component.notifications()).toEqual([]);
    expect(component.unreadCount()).toBeNull();
    expect(component.selected()).toBeNull();
  });

  it('blocks an inactive account', () => {
    profile.set({ ...user, isActive: false });
    render();

    expect(component.canView()).toBe(false);
    expect(component.notifications()).toEqual([]);
  });

  it('blocks an unverified account', () => {
    profile.set({ ...user, emailConfirmed: false });
    render();

    expect(component.canView()).toBe(false);
  });

  it('requests unread notifications', () => {
    component.setUnreadOnly(true);

    expect(api.getNotifications).toHaveBeenLastCalledWith({
      unreadOnly: true,
      page: 1,
      pageSize: 20,
    });
  });

  it('trims the notification type filter', () => {
    component.typeFilter = ' InterviewScheduled ';
    component.load();

    expect(api.getNotifications).toHaveBeenLastCalledWith({
      unreadOnly: false,
      type: 'InterviewScheduled',
      page: 1,
      pageSize: 20,
    });
  });

  it('rejects an oversized type filter', () => {
    api.getNotifications.mockClear();

    component.typeFilter = 'x'.repeat(101);
    component.load();

    expect(api.getNotifications).not.toHaveBeenCalled();
    expect(component.error()).toBeTruthy();
  });

  it('clears filters', () => {
    component.typeFilter = 'OfferIssued';
    component.setUnreadOnly(true);
    component.clearFilters();

    expect(api.getNotifications).toHaveBeenLastCalledWith({
      unreadOnly: false,
      page: 1,
      pageSize: 20,
    });
  });

  it('preserves applied filters during pagination', () => {
    api.getNotifications.mockReturnValue(of({
      ...list,
      totalCount: 41,
    }));

    component.typeFilter = 'InterviewScheduled';
    component.load();

    component.typeFilter = 'UnappliedDraft';

    api.getNotifications.mockReturnValue(of({
      ...list,
      totalCount: 41,
      page: 2,
    }));

    component.goToPage(2);

    expect(api.getNotifications).toHaveBeenLastCalledWith({
      unreadOnly: false,
      type: 'InterviewScheduled',
      page: 2,
      pageSize: 20,
    });

    expect(component.page()).toBe(2);
  });

  it('rejects invalid page numbers', () => {
    api.getNotifications.mockClear();

    for (const value of [0, -1, 1.5, 100001, 2]) {
      component.goToPage(value);
    }

    expect(api.getNotifications).not.toHaveBeenCalled();
  });

  it('renders an empty state', () => {
    api.getNotifications.mockReturnValue(of({
      ...list,
      items: [],
      totalCount: 0,
      unreadCount: 0,
    }));

    component.retry();
    render();

    expect(fixture.nativeElement.textContent)
      .toContain('No notifications found');
  });

  it('prevents duplicate list requests', () => {
    const pending = new Subject<NotificationListResponse>();

    api.getNotifications.mockClear();
    api.getNotifications.mockReturnValue(pending);

    component.retry();
    component.retry();
    component.load();

    expect(component.loading()).toBe(true);
    expect(api.getNotifications).toHaveBeenCalledTimes(1);

    pending.next(list);
    pending.complete();

    expect(component.loading()).toBe(false);
  });

  it.each([0, 400, 401, 403, 429, 500])(
    'handles list HTTP error %s',
    status => {
      api.getNotifications.mockReturnValue(fail(status));

      component.retry();

      expect(component.error()).toBeTruthy();
      expect(component.loading()).toBe(false);
      expect(component.unreadCount()).toBeNull();
      expect(component.notifications()).toEqual([]);
    },
  );

  it('recovers from a list error', () => {
    api.getNotifications.mockReturnValue(fail(500));
    component.retry();

    api.getNotifications.mockReturnValue(of(list));
    component.retry();

    expect(component.error()).toBe('');
    expect(component.notifications()).toEqual([item]);
  });

  it.each([
    { page: 2 },
    { pageSize: 50 },
    { totalCount: -1 },
    { unreadCount: -1 },
    { unreadCount: 1.5 },
    { items: null },
    { items: [item, item], totalCount: 2 },
    { items: [{ ...item, createdAtUtc: 'invalid' }] },
    { items: [{ ...item, notificationId: 'invalid' }] },
    { items: [{ ...item, isRead: true }] },
  ])('rejects malformed list response %#', patch => {
    api.getNotifications.mockReturnValue(of({
      ...list,
      ...patch,
    }));

    component.retry();

    expect(component.error()).toBeTruthy();
    expect(component.notifications()).toEqual([]);
    expect(component.unreadCount()).toBeNull();
  });

  it('rejects read items in unread-only results', () => {
    api.getNotifications.mockReturnValue(of({
      ...list,
      items: [readItem],
    }));

    component.setUnreadOnly(true);

    expect(component.error()).toBeTruthy();
  });

  it('loads notification details without marking read', () => {
    open();

    expect(api.getNotification).toHaveBeenCalledWith(id);
    expect(component.selected()).toEqual(item);
    expect(api.markAsRead).not.toHaveBeenCalled();
  });

  it('rejects details outside the loaded list', () => {
    component.openDetails(otherId);
    component.openDetails('invalid');

    expect(api.getNotification).not.toHaveBeenCalled();
  });

  it('rejects a mismatched notification detail response', () => {
    api.getNotification.mockReturnValue(of({
      ...detail,
      notification: {
        ...item,
        notificationId: otherId,
      },
    }));

    open();

    expect(component.selected()).toBeNull();
    expect(component.detailError()).toBeTruthy();
  });

  it('handles detail request failure', () => {
    api.getNotification.mockReturnValue(fail(404));

    open();

    expect(component.detailError()).toBeTruthy();
    expect(component.selected()).toBeNull();
  });

  it('ignores details arriving after close', () => {
    const pending =
      new Subject<NotificationOperationResponse>();

    api.getNotification.mockReturnValue(pending);

    component.openDetails(id);
    component.closeDetails();

    pending.next(detail);
    pending.complete();

    expect(component.selected()).toBeNull();
  });

  it('does not execute backend-provided deep links', () => {
    api.getNotification.mockReturnValue(of({
      ...detail,
      notification: {
        ...item,
        deepLink: 'javascript:alert(1)',
      },
    }));

    open();

    expect(
      fixture.nativeElement.querySelector(
        'a[href^="javascript:"]',
      ),
    ).toBeNull();
  });

  it('marks the selected unread notification', () => {
    open();
    component.markSelectedAsRead();

    expect(api.markAsRead).toHaveBeenCalledWith(id);
    expect(component.actionSuccess()).toBeTruthy();
    expect(api.getNotifications).toHaveBeenCalledTimes(2);
  });

  it('does not mark an already-read notification', () => {
    api.getNotification.mockReturnValue(of({
      ...detail,
      notification: readItem,
    }));

    open();
    component.markSelectedAsRead();

    expect(api.markAsRead).not.toHaveBeenCalled();
  });

  it('requires a selected notification before writing', () => {
    component.markSelectedAsRead();

    expect(api.markAsRead).not.toHaveBeenCalled();
  });

  it('prevents duplicate mark-read requests', () => {
    const pending =
      new Subject<NotificationOperationResponse>();

    api.markAsRead.mockReturnValue(pending);

    open();
    component.markSelectedAsRead();
    component.markSelectedAsRead();

    expect(component.saving()).toBe(true);
    expect(api.markAsRead).toHaveBeenCalledTimes(1);

    pending.next(readResult);
    pending.complete();

    expect(component.saving()).toBe(false);
  });

  it('accepts an idempotent zero-count read response', () => {
    api.markAsRead.mockReturnValue(of({
      ...readResult,
      updatedCount: 0,
    }));

    open();
    component.markSelectedAsRead();

    expect(component.actionSuccess()).toBeTruthy();
  });

  it('refreshes unread count from the backend', () => {
    open();

    api.getNotifications.mockReturnValue(of({
      ...list,
      items: [readItem],
      unreadCount: 3,
    }));

    component.markSelectedAsRead();

    expect(component.unreadCount()).toBe(3);
    expect(component.notifications()).toEqual([readItem]);
    expect(component.refreshRequired()).toBe(false);
  });

  it.each([
    { success: false },
    { notification: null },
    { notification: item },
    {
      notification: {
        ...readItem,
        notificationId: otherId,
      },
    },
    { updatedCount: -1 },
    { updatedCount: 2 },
  ])('rejects invalid mark-read response %#', patch => {
    api.markAsRead.mockReturnValue(of({
      ...readResult,
      ...patch,
    }));

    open();
    component.markSelectedAsRead();

    expect(component.actionSuccess()).toBe('');
    expect(component.actionError()).toBeTruthy();
    expect(component.refreshRequired()).toBe(true);
    expect(component.unreadCount()).toBeNull();
  });

  it.each([0, 401, 403, 404, 429, 500])(
    'requires refresh after mark-read error %s',
    status => {
      api.markAsRead.mockReturnValue(fail(status));

      open();
      component.markSelectedAsRead();

      expect(component.refreshRequired()).toBe(true);
      expect(component.actionError()).toBeTruthy();
      expect(component.actionSuccess()).toBe('');

      component.markSelectedAsRead();

      expect(api.markAsRead).toHaveBeenCalledTimes(1);
    },
  );

  it('requires explicit confirmation for mark all', () => {
    component.confirmMarkAllAsRead();

    expect(api.markAllAsRead).not.toHaveBeenCalled();

    component.requestMarkAllAsRead();

    expect(component.confirmAll()).toBe(true);
    expect(api.markAllAsRead).not.toHaveBeenCalled();
  });

  it('cancels mark-all confirmation without writing', () => {
    component.requestMarkAllAsRead();
    component.cancelMarkAllAsRead();
    component.confirmMarkAllAsRead();

    expect(component.confirmAll()).toBe(false);
    expect(api.markAllAsRead).not.toHaveBeenCalled();
  });

  it('marks all notifications after confirmation', () => {
    component.requestMarkAllAsRead();
    component.confirmMarkAllAsRead();

    expect(api.markAllAsRead).toHaveBeenCalledTimes(1);
    expect(component.confirmAll()).toBe(false);
    expect(component.actionSuccess()).toBeTruthy();
  });

  it('accepts a zero-count mark-all response', () => {
    api.markAllAsRead.mockReturnValue(of({
      ...allResult,
      updatedCount: 0,
    }));

    component.requestMarkAllAsRead();
    component.confirmMarkAllAsRead();

    expect(component.actionSuccess()).toBeTruthy();
  });

  it('disables mark all when unread count is zero', () => {
    api.getNotifications.mockReturnValue(of({
      ...list,
      items: [readItem],
      unreadCount: 0,
    }));

    component.retry();
    component.requestMarkAllAsRead();

    expect(component.confirmAll()).toBe(false);
    expect(component.canMarkAllAsRead()).toBe(false);
  });

  it('prevents duplicate mark-all requests', () => {
    const pending =
      new Subject<NotificationOperationResponse>();

    api.markAllAsRead.mockReturnValue(pending);

    component.requestMarkAllAsRead();
    component.confirmMarkAllAsRead();
    component.confirmMarkAllAsRead();

    expect(api.markAllAsRead).toHaveBeenCalledTimes(1);

    pending.next(allResult);
    pending.complete();
  });

  it.each([
    { success: false },
    { notification: item },
    { updatedCount: -1 },
    { updatedCount: 1.5 },
  ])('rejects malformed mark-all response %#', patch => {
    api.markAllAsRead.mockReturnValue(of({
      ...allResult,
      ...patch,
    }));

    component.requestMarkAllAsRead();
    component.confirmMarkAllAsRead();

    expect(component.actionSuccess()).toBe('');
    expect(component.refreshRequired()).toBe(true);
  });

  it('requires refresh after mark-all failure', () => {
    api.markAllAsRead.mockReturnValue(fail(500));

    component.requestMarkAllAsRead();
    component.confirmMarkAllAsRead();

    expect(component.actionError()).toBeTruthy();
    expect(component.refreshRequired()).toBe(true);
    expect(component.canMarkAllAsRead()).toBe(false);
  });

  it('restores actions after a successful refresh', () => {
    api.markAllAsRead.mockReturnValue(fail(500));

    component.requestMarkAllAsRead();
    component.confirmMarkAllAsRead();
    component.retry();

    expect(component.refreshRequired()).toBe(false);
    expect(component.canMarkAllAsRead()).toBe(true);
  });

  it('ignores an old list response after account change', () => {
    const pending =
      new Subject<NotificationListResponse>();

    api.getNotifications.mockReturnValue(pending);
    component.retry();

    api.getNotifications.mockReturnValue(of({
      ...list,
      items: [],
      totalCount: 0,
      unreadCount: 0,
    }));

    profile.set({
      ...user,
      userId: otherId,
    });

    render();

    pending.next(list);
    pending.complete();

    expect(component.notifications()).toEqual([]);
    expect(component.unreadCount()).toBe(0);
  });

  it('ignores an old detail response after logout', () => {
    const pending =
      new Subject<NotificationOperationResponse>();

    api.getNotification.mockReturnValue(pending);

    component.openDetails(id);

    profile.set(null);
    render();

    pending.next(detail);
    pending.complete();

    expect(component.selected()).toBeNull();
  });

  it('ignores an old mutation response after logout', () => {
    const pending =
      new Subject<NotificationOperationResponse>();

    api.markAsRead.mockReturnValue(pending);

    open();
    component.markSelectedAsRead();

    profile.set(null);
    render();

    pending.next(readResult);
    pending.complete();

    expect(component.actionSuccess()).toBe('');
    expect(component.notifications()).toEqual([]);
    expect(component.unreadCount()).toBeNull();
  });

  it('blocks mutation after session eligibility changes', () => {
    open();

    profile.set({
      ...user,
      isActive: false,
    });

    component.markSelectedAsRead();

    expect(api.markAsRead).not.toHaveBeenCalled();
  });
});
