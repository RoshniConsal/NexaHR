import { signal } from '@angular/core';

import {
  ComponentFixture,
  TestBed,
} from '@angular/core/testing';

import {
  HttpErrorResponse,
} from '@angular/common/http';

import {
  of,
  Subject,
  throwError,
  EMPTY,
} from 'rxjs';

import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AuditEvents } from './audit-events';

import {
  AuthService,
} from '../../../../core/auth/auth.service';

import type {
  UserProfile,
} from '../../../../core/auth/auth.models';

import {
  AuditApiService,
} from '../../services/audit-api.service';

import type {
  AuditEventResponse,
  AuditEventListResponse,
} from '../../models/audit.models';

describe('AuditEvents', () => {
  const actor =
    '11111111-1111-4111-8111-111111111111';

  const other =
    '22222222-2222-4222-8222-222222222222';

  const eventId =
    '33333333-3333-4333-8333-333333333333';

  const entityId =
    '44444444-4444-4444-8444-444444444444';

  const user: UserProfile = {
    userId: actor,
    fullName: 'Test HR Manager',
    email: 'hr@example.test',
    phoneNumber: null,
    role: 'HRManager',
    emailConfirmed: true,
    isActive: true,
  };

  const item: AuditEventResponse = {
    eventId,
    actorUserId: actor,
    actorRole: 'HRManager',
    module: 'Departments',
    action: 'DepartmentCreated',
    entityType: 'Department',
    entityId,
    outcome: 'success',
    reasonCode: null,
    correlationId: null,
    createdAtUtc: '2026-12-02T10:00:00Z',
    isRedacted: true,
  };

  const redacted: AuditEventResponse = {
    ...item,
    actorUserId: null,
    entityId: null,
    correlationId: null,
  };

  const list: AuditEventListResponse = {
    items: [item],
    page: 1,
    pageSize: 20,
    totalCount: 1,
  };

  const empty: AuditEventListResponse = {
    ...list,
    items: [],
    totalCount: 0,
  };

  const api = {
    getAuditEvents: vi.fn(),
    getAuditEvent: vi.fn(),
    exportAuditEvents: vi.fn(),
  };

  let fixture: ComponentFixture<AuditEvents>;
  let component: AuditEvents;

  let profile: ReturnType<
    typeof signal<UserProfile | null>
  >;

  function render(): void {
    fixture.detectChanges();
  }

  function fail(status: number) {
    return throwError(() =>
      new HttpErrorResponse({ status }),
    );
  }

  function switchToCeo(): void {
    api.getAuditEvents.mockReturnValue(
      of({
        ...list,
        items: [redacted],
      }),
    );

    profile.set({
      ...user,
      userId: other,
      role: 'CEO',
    });

    render();
  }

  beforeEach(async () => {
    vi.resetAllMocks();

    profile = signal<UserProfile | null>(user);

    api.getAuditEvents.mockReturnValue(of(list));
    api.getAuditEvent.mockReturnValue(of(item));
    api.exportAuditEvents.mockReturnValue(EMPTY);

    await TestBed.configureTestingModule({
      imports: [AuditEvents],
      providers: [
        {
          provide: AuthService,
          useValue: { profile },
        },
        {
          provide: AuditApiService,
          useValue: api,
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AuditEvents);
    component = fixture.componentInstance;

    render();
  });

  it('creates the audit component', () => {
    expect(component).toBeTruthy();
  });

  it('automatically loads the first page', () => {
    expect(api.getAuditEvents)
      .toHaveBeenCalledWith({
        page: 1,
        pageSize: 20,
      });
  });

  it('allows an eligible HR Manager', () => {
    expect(component.canView()).toBe(true);
    expect(component.canExport()).toBe(true);
  });

  it('renders authorized audit records', () => {
    expect(component.events()).toEqual([item]);

    expect(fixture.nativeElement.textContent)
      .toContain('DepartmentCreated');
  });

  it('allows CEO to view redacted records', () => {
    switchToCeo();

    expect(component.canView()).toBe(true);
    expect(component.events()).toEqual([redacted]);
    expect(component.canExport()).toBe(false);
  });

  it('hides the CSV button from CEO', () => {
    switchToCeo();

    expect(fixture.nativeElement.textContent)
      .not.toContain('Download CSV');
  });

  it.each(['Employee', 'Candidate'] as const)(
    'blocks audit access for %s',
    role => {
      api.getAuditEvents.mockClear();

      profile.set({ ...user, role });

      render();

      expect(component.canView()).toBe(false);
      expect(component.events()).toEqual([]);
      expect(component.canExport()).toBe(false);

      expect(api.getAuditEvents)
        .not.toHaveBeenCalled();
    },
  );

  it.each([
    { isActive: false },
    { emailConfirmed: false },
  ])('blocks ineligible accounts', fields => {
    profile.set({ ...user, ...fields });

    render();

    expect(component.canView()).toBe(false);
    expect(component.events()).toEqual([]);
  });

  it('clears records after logout', () => {
    profile.set(null);

    render();

    expect(component.canView()).toBe(false);
    expect(component.events()).toEqual([]);
    expect(component.detail()).toBeNull();
    expect(component.totalCount()).toBe(0);
  });

  it('renders an empty response', () => {
    api.getAuditEvents.mockReturnValue(of(empty));

    component.refresh();

    render();

    expect(component.events()).toEqual([]);
    expect(component.totalCount()).toBe(0);
    expect(component.error()).toBe('');
  });

  it('tracks pending list requests', () => {
    const pending =
      new Subject<AuditEventListResponse>();

    api.getAuditEvents.mockReturnValue(pending);

    component.refresh();

    expect(component.loading()).toBe(true);

    pending.next(list);
    pending.complete();

    expect(component.loading()).toBe(false);
    expect(component.events()).toEqual([item]);
  });

  it.each([0, 400, 401, 403, 429, 500])(
    'handles list HTTP error %s',
    status => {
      api.getAuditEvents.mockReturnValue(fail(status));

      component.refresh();

      expect(component.error()).not.toBe('');
      expect(component.loading()).toBe(false);
      expect(component.events()).toEqual([]);
    },
  );

  it('rejects a list without a response', () => {
    api.getAuditEvents.mockReturnValue(EMPTY);

    component.refresh();

    expect(component.error()).not.toBe('');
    expect(component.loading()).toBe(false);
  });

  it('rejects records belonging to another HR user', () => {
    api.getAuditEvents.mockReturnValue(
      of({
        ...list,
        items: [
          { ...item, actorUserId: other },
        ],
      }),
    );

    component.refresh();

    expect(component.events()).toEqual([]);
    expect(component.error()).not.toBe('');
  });

  it('rejects identity disclosure to CEO', () => {
    switchToCeo();

    api.getAuditEvents.mockReturnValue(of(list));

    component.refresh();

    expect(component.events()).toEqual([]);
    expect(component.error()).not.toBe('');
  });

  it('applies normalized filters', () => {
    component.draft.module = ' Departments ';

    component.applyFilters();

    expect(api.getAuditEvents)
      .toHaveBeenLastCalledWith({
        module: 'Departments',
        page: 1,
        pageSize: 20,
      });
  });

  it('does not submit invalid filters', () => {
    api.getAuditEvents.mockClear();

    component.draft.module = 'x'.repeat(51);

    component.applyFilters();

    expect(component.filterError()).not.toBe('');

    expect(api.getAuditEvents)
      .not.toHaveBeenCalled();
  });

  it('clears applied filters', () => {
    component.draft.module = 'Departments';
    component.applyFilters();

    component.clearFilters();

    expect(component.appliedFilters()).toEqual({});

    expect(api.getAuditEvents)
      .toHaveBeenLastCalledWith({
        page: 1,
        pageSize: 20,
      });
  });

  it('rejects CEO identity filters', () => {
    switchToCeo();

    api.getAuditEvents.mockClear();

    component.draft.actorUserId = actor;
    component.applyFilters();

    expect(component.filterError()).not.toBe('');

    expect(api.getAuditEvents)
      .not.toHaveBeenCalled();
  });

  it('loads the next available page', () => {
    api.getAuditEvents.mockReturnValue(
      of({ ...list, totalCount: 21 }),
    );

    component.refresh();

    api.getAuditEvents.mockReturnValue(
      of({ ...list, page: 2, totalCount: 21 }),
    );

    component.nextPage();

    expect(component.page()).toBe(2);

    expect(api.getAuditEvents)
      .toHaveBeenLastCalledWith({
        page: 2,
        pageSize: 20,
      });
  });

  it('does not navigate before the first page', () => {
    api.getAuditEvents.mockClear();

    component.previousPage();

    expect(api.getAuditEvents)
      .not.toHaveBeenCalled();
  });

  it('does not navigate beyond the last page', () => {
    api.getAuditEvents.mockClear();

    component.nextPage();

    expect(api.getAuditEvents)
      .not.toHaveBeenCalled();
  });

  it('opens an authorized audit event', () => {
    component.openDetails(eventId);

    expect(api.getAuditEvent)
      .toHaveBeenCalledWith(eventId);

    expect(component.detail()).toEqual(item);
  });

  it('blocks detail requests outside the current list', () => {
    component.openDetails(other);

    expect(api.getAuditEvent)
      .not.toHaveBeenCalled();
  });

  it('rejects a mismatched detail response', () => {
    api.getAuditEvent.mockReturnValue(
      of({ ...item, eventId: other }),
    );

    component.openDetails(eventId);

    expect(component.detail()).toBeNull();
    expect(component.detailError()).not.toBe('');
  });

  it('rejects unauthorized detail records', () => {
    api.getAuditEvent.mockReturnValue(
      of({ ...item, actorUserId: other }),
    );

    component.openDetails(eventId);

    expect(component.detail()).toBeNull();
    expect(component.detailError()).not.toBe('');
  });

  it('handles unavailable audit details', () => {
    api.getAuditEvent.mockReturnValue(fail(404));

    component.openDetails(eventId);

    expect(component.detail()).toBeNull();
    expect(component.detailError()).not.toBe('');
    expect(component.detailLoading()).toBe(false);
  });

  it('clears details when closed', () => {
    component.openDetails(eventId);
    component.closeDetails();

    expect(component.detail()).toBeNull();
    expect(component.selectedEventId()).toBeNull();
  });

  it('ignores a detail response after logout', () => {
    const pending = new Subject<AuditEventResponse>();

    api.getAuditEvent.mockReturnValue(pending);

    component.openDetails(eventId);

    profile.set(null);
    render();

    pending.next(item);
    pending.complete();

    expect(component.detail()).toBeNull();
    expect(component.events()).toEqual([]);
  });

  it('ignores a list response after logout', () => {
    const pending =
      new Subject<AuditEventListResponse>();

    api.getAuditEvents.mockReturnValue(pending);

    component.refresh();

    profile.set(null);
    render();

    pending.next(list);
    pending.complete();

    expect(component.events()).toEqual([]);
  });

  it('clears old records after account switch', () => {
    api.getAuditEvents.mockReturnValue(of(empty));

    profile.set({ ...user, userId: other });

    render();

    expect(component.events()).toEqual([]);
    expect(component.detail()).toBeNull();
  });

  it('blocks CEO export requests', () => {
    switchToCeo();

    component.exportCsv();

    expect(api.exportAuditEvents)
      .not.toHaveBeenCalled();
  });

  it('exports applied filters without pagination', () => {
    component.draft.module = 'Departments';
    component.applyFilters();

    component.draft.module = 'Company';

    component.exportCsv();

    expect(api.exportAuditEvents)
      .toHaveBeenCalledWith({
        module: 'Departments',
      });
  });

  it('prevents duplicate export requests', () => {
    const pending = new Subject<Blob>();

    api.exportAuditEvents.mockReturnValue(pending);

    component.exportCsv();
    component.exportCsv();

    expect(api.exportAuditEvents)
      .toHaveBeenCalledOnce();

    expect(component.exportLoading()).toBe(true);

    pending.complete();
  });

  it('handles the export record limit error', () => {
    api.exportAuditEvents.mockReturnValue(fail(400));

    component.exportCsv();

    expect(component.exportError())
      .toContain('10,000');

    expect(component.exportLoading()).toBe(false);
  });

  it('handles an empty export response', () => {
    component.exportCsv();

    expect(component.exportError()).not.toBe('');
    expect(component.exportLoading()).toBe(false);
  });

  it('cancels pending export on logout', () => {
    const pending = new Subject<Blob>();

    api.exportAuditEvents.mockReturnValue(pending);

    component.exportCsv();

    profile.set(null);
    render();

    expect(pending.observed).toBe(false);
    expect(component.exportLoading()).toBe(false);
    expect(component.exportMessage()).toBe('');
  });

  it('cancels pending export when filters change', () => {
    const pending = new Subject<Blob>();

    api.exportAuditEvents.mockReturnValue(pending);

    component.exportCsv();

    component.draft.module = 'Company';
    component.applyFilters();

    expect(pending.observed).toBe(false);
    expect(component.exportLoading()).toBe(false);
  });

  it('cancels pending requests on destruction', () => {
    const pending = new Subject<Blob>();

    api.exportAuditEvents.mockReturnValue(pending);

    component.exportCsv();

    fixture.destroy();

    expect(pending.observed).toBe(false);
  });
});
