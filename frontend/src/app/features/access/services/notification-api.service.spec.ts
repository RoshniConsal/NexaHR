import {
  provideHttpClient,
} from '@angular/common/http';

import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';

import { TestBed } from '@angular/core/testing';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { NotificationApiService } from './notification-api.service';

import type {
  NotificationResponse,
  NotificationListResponse,
  NotificationOperationResponse,
} from '../models/notification.models';

describe('NotificationApiService', () => {
  const base = '/api/v1/notifications';

  const id = '11111111-1111-4111-8111-111111111111';

  const notification: NotificationResponse = {
    notificationId: id,
    type: 'InterviewScheduled',
    title: 'Interview scheduled',
    message: 'Your interview has been scheduled.',
    deepLink: null,
    isRead: false,
    readAtUtc: null,
    createdAtUtc: '2026-12-02T08:00:00Z',
  };

  const readNotification: NotificationResponse = {
    ...notification,
    isRead: true,
    readAtUtc: '2026-12-02T09:00:00Z',
  };

  const list: NotificationListResponse = {
    items: [notification],
    page: 1,
    pageSize: 20,
    totalCount: 1,
    unreadCount: 7,
  };

  const detail: NotificationOperationResponse = {
    success: true,
    code: 'success',
    message: 'Notification retrieved successfully.',
    updatedCount: 0,
    notification,
  };

  const readResult: NotificationOperationResponse = {
    success: true,
    code: 'success',
    message: 'Notification marked as read.',
    updatedCount: 1,
    notification: readNotification,
  };

  const allReadResult: NotificationOperationResponse = {
    success: true,
    code: 'success',
    message: 'All own notifications marked as read.',
    updatedCount: 7,
    notification: null,
  };

  let service: NotificationApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    service = TestBed.inject(NotificationApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('creates the notification API service', () => {
    expect(service).toBeTruthy();
  });

  it('requests the own notification list', () => {
    const next = vi.fn();

    service.getNotifications().subscribe(next);

    const request = http.expectOne(base);

    expect(request.request.method).toBe('GET');
    expect(request.request.body).toBeNull();
    expect(request.request.params.keys()).toEqual([]);

    request.flush(list);

    expect(next).toHaveBeenCalledWith(list);
  });

  it('preserves the independent unread count', () => {
    const next = vi.fn();

    service.getNotifications().subscribe(next);

    http.expectOne(base).flush(list);

    expect(next.mock.calls[0][0].unreadCount).toBe(7);
    expect(next.mock.calls[0][0].totalCount).toBe(1);
  });

  it('supports the unread-only filter', () => {
    service.getNotifications({
      unreadOnly: true,
    }).subscribe();

    const request = http.expectOne(
      r => r.url === base,
    );

    expect(request.request.params.get('unreadOnly'))
      .toBe('true');

    request.flush(list);
  });

  it('preserves an explicit false unread filter', () => {
    service.getNotifications({
      unreadOnly: false,
    }).subscribe();

    const request = http.expectOne(
      r => r.url === base,
    );

    expect(request.request.params.get('unreadOnly'))
      .toBe('false');

    request.flush(list);
  });

  it('trims the notification type filter', () => {
    service.getNotifications({
      type: ' InterviewScheduled ',
    }).subscribe();

    const request = http.expectOne(
      r => r.url === base,
    );

    expect(request.request.params.get('type'))
      .toBe('InterviewScheduled');

    request.flush(list);
  });

  it('omits a blank notification type', () => {
    service.getNotifications({
      type: '   ',
    }).subscribe();

    const request = http.expectOne(base);

    expect(request.request.params.has('type'))
      .toBe(false);

    request.flush(list);
  });

  it('preserves backend-defined notification types', () => {
    service.getNotifications({
      type: 'FutureNotificationType',
    }).subscribe();

    const request = http.expectOne(
      r => r.url === base,
    );

    expect(request.request.params.get('type'))
      .toBe('FutureNotificationType');

    request.flush(list);
  });

  it('sends the requested page and page size', () => {
    service.getNotifications({
      page: 3,
      pageSize: 50,
    }).subscribe();

    const request = http.expectOne(
      r => r.url === base,
    );

    expect(request.request.params.get('page'))
      .toBe('3');

    expect(request.request.params.get('pageSize'))
      .toBe('50');

    request.flush({
      ...list,
      page: 3,
      pageSize: 50,
    });
  });

  it('combines filters and pagination', () => {
    service.getNotifications({
      unreadOnly: true,
      type: 'OfferIssued',
      page: 2,
      pageSize: 20,
    }).subscribe();

    const request = http.expectOne(
      r => r.url === base,
    );

    expect(request.request.params.keys().sort())
      .toEqual([
        'page',
        'pageSize',
        'type',
        'unreadOnly',
      ]);

    expect(request.request.params.get('type'))
      .toBe('OfferIssued');

    expect(request.request.params.get('unreadOnly'))
      .toBe('true');

    expect(request.request.params.get('page'))
      .toBe('2');

    expect(request.request.params.get('pageSize'))
      .toBe('20');

    request.flush({
      ...list,
      page: 2,
    });
  });

  it('does not send an actor or recipient identity', () => {
    const query = {
      page: 1,
      userId: 'other-user',
      recipientUserId: 'other-recipient',
      role: 'CEO',
    };

    service.getNotifications(query).subscribe();

    const request = http.expectOne(
      r => r.url === base,
    );

    expect(request.request.params.keys())
      .toEqual(['page']);

    expect(request.request.body).toBeNull();

    request.flush(list);
  });

  it('preserves an empty notification response', () => {
    const next = vi.fn();

    const empty: NotificationListResponse = {
      items: [],
      page: 1,
      pageSize: 20,
      totalCount: 0,
      unreadCount: 0,
    };

    service.getNotifications().subscribe(next);

    http.expectOne(base).flush(empty);

    expect(next).toHaveBeenCalledWith(empty);
  });

  it('retrieves own notification details', () => {
    const next = vi.fn();

    service.getNotification(id).subscribe(next);

    const request = http.expectOne(`${base}/${id}`);

    expect(request.request.method).toBe('GET');
    expect(request.request.body).toBeNull();

    request.flush(detail);

    expect(next).toHaveBeenCalledWith(detail);
  });

  it('does not mark a notification read when viewing details', () => {
    service.getNotification(id).subscribe();

    http.expectOne(`${base}/${id}`).flush(detail);

    http.expectNone(
      r => r.method === 'PUT' ||
           r.method === 'POST',
    );
  });

  it('encodes the notification detail path segment', () => {
    const unsafeId = 'example/../other?value=1';

    service.getNotification(unsafeId).subscribe();

    const request = http.expectOne(
      `${base}/${encodeURIComponent(unsafeId)}`,
    );

    expect(request.request.method).toBe('GET');

    request.flush(detail);
  });

  it('marks one notification as read without a request body', () => {
    const next = vi.fn();

    service.markAsRead(id).subscribe(next);

    const request = http.expectOne(
      `${base}/${id}/read`,
    );

    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toBeNull();

    request.flush(readResult);

    expect(next).toHaveBeenCalledWith(readResult);
  });

  it('encodes the mark-read path segment', () => {
    const unsafeId = 'example/other?value=1';

    service.markAsRead(unsafeId).subscribe();

    const request = http.expectOne(
      `${base}/${encodeURIComponent(unsafeId)}/read`,
    );

    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toBeNull();

    request.flush(readResult);
  });

  it('preserves an already-read successful response', () => {
    const next = vi.fn();

    const result = {
      ...readResult,
      updatedCount: 0,
    };

    service.markAsRead(id).subscribe(next);

    http.expectOne(`${base}/${id}/read`)
      .flush(result);

    expect(next).toHaveBeenCalledWith(result);
  });

  it('marks all own notifications read without filters or body', () => {
    const next = vi.fn();

    service.markAllAsRead().subscribe(next);

    const request = http.expectOne(
      `${base}/mark-all-read`,
    );

    expect(request.request.method).toBe('POST');
    expect(request.request.body).toBeNull();
    expect(request.request.params.keys()).toEqual([]);

    request.flush(allReadResult);

    expect(next).toHaveBeenCalledWith(allReadResult);
  });

  it('preserves a zero-count mark-all-read response', () => {
    const next = vi.fn();

    const result = {
      ...allReadResult,
      updatedCount: 0,
    };

    service.markAllAsRead().subscribe(next);

    http.expectOne(`${base}/mark-all-read`)
      .flush(result);

    expect(next).toHaveBeenCalledWith(result);
  });

  it('preserves the null deep link', () => {
    const next = vi.fn();

    service.getNotification(id).subscribe(next);

    http.expectOne(`${base}/${id}`).flush(detail);

    expect(
      next.mock.calls[0][0].notification.deepLink,
    ).toBeNull();
  });

  it.each([400, 401, 403, 429, 500])(
    'propagates list HTTP error %s',
    status => {
      const error = vi.fn();
      const next = vi.fn();

      service.getNotifications().subscribe({
        next,
        error,
      });

      http.expectOne(base).flush(
        { message: 'Request failed.' },
        {
          status,
          statusText: 'Request failed',
        },
      );

      expect(error).toHaveBeenCalledTimes(1);
      expect(error.mock.calls[0][0].status)
        .toBe(status);

      expect(next).not.toHaveBeenCalled();
    },
  );

  it('propagates a notification not-found response', () => {
    const error = vi.fn();

    service.getNotification(id).subscribe({ error });

    http.expectOne(`${base}/${id}`).flush(
      {
        success: false,
        code: 'not_found',
        message: 'Notification not found.',
      },
      {
        status: 404,
        statusText: 'Not Found',
      },
    );

    expect(error.mock.calls[0][0].status).toBe(404);
    expect(error.mock.calls[0][0].error.code)
      .toBe('not_found');
  });

  it('does not report success for a denied mark-read request', () => {
    const next = vi.fn();
    const error = vi.fn();

    service.markAsRead(id).subscribe({
      next,
      error,
    });

    http.expectOne(`${base}/${id}/read`).flush(
      null,
      {
        status: 403,
        statusText: 'Forbidden',
      },
    );

    expect(error.mock.calls[0][0].status).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('does not report success for a failed mark-all-read request', () => {
    const next = vi.fn();
    const error = vi.fn();

    service.markAllAsRead().subscribe({
      next,
      error,
    });

    http.expectOne(`${base}/mark-all-read`).flush(
      null,
      {
        status: 500,
        statusText: 'Server Error',
      },
    );

    expect(error.mock.calls[0][0].status).toBe(500);
    expect(next).not.toHaveBeenCalled();
  });

  it('propagates a network failure', () => {
    const error = vi.fn();

    service.getNotifications().subscribe({ error });

    http.expectOne(base).error(
      new ProgressEvent('error'),
    );

    expect(error.mock.calls[0][0].status).toBe(0);
  });
});
