import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';

import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';

import { Subscription } from 'rxjs';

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
  AuditAccessRole,
  AuditEventFilters,
  AuditEventResponse,
} from '../../models/audit.models';

import {
  isValidAuditList,
  isValidAuditEvent,
  isAuditGuid,
} from './audit-validation';

import {
  emptyAuditFilters,
  validateAuditFilters,
} from './audit-filters';

import {
  isValidAuditCsv,
  downloadAuditCsv,
} from './audit-csv';

@Component({
  selector: 'app-audit-events',
  standalone: true,
  imports: [DatePipe, FormsModule],
  templateUrl: './audit-events.html',
  styleUrl: './audit-events.scss',
})
export class AuditEvents {
  private readonly auth = inject(AuthService);
  private readonly api = inject(AuditApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly owner =
    signal<UserProfile | null>(null);

  private readonly records =
    signal<readonly AuditEventResponse[]>([]);

  private readonly count = signal(0);

  private request: Subscription | null = null;
  private generation = 0;

  private exportRequest: Subscription | null = null;
  private exportGeneration = 0;

  readonly exportLoading = signal(false);
  readonly exportError = signal('');
  readonly exportMessage = signal('');

  readonly canExport = computed(() =>
    this.canView() &&
    this.role() === 'HRManager',
  );

  private detailRequest: Subscription | null = null;
  private detailGeneration = 0;

  private readonly detailRecord =
    signal<AuditEventResponse | null>(null);

  readonly selectedEventId =
    signal<string | null>(null);

  readonly detailLoading = signal(false);
  readonly detailError = signal('');

  readonly detail = computed(() =>
    this.canView() ? this.detailRecord() : null,
  );

  readonly pageSize = 20;
  readonly page = signal(1);
  readonly loading = signal(false);
  readonly error = signal('');

  draft = emptyAuditFilters();

  readonly filterError = signal('');

  readonly appliedFilterCount = computed(() =>
    Object.keys(this.appliedFilters()).length,
  );

  readonly appliedFilters =
    signal<AuditEventFilters>({});

  readonly profile = computed(() => {
    const profile = this.auth.profile();

    if (
      !profile ||
      !profile.isActive ||
      !profile.emailConfirmed ||
      (
        profile.role !== 'CEO' &&
        profile.role !== 'HRManager'
      )
    ) {
      return null;
    }

    return profile;
  });

  readonly role = computed<AuditAccessRole | null>(
    () => {
      const role = this.profile()?.role;

      return role === 'CEO' ||
        role === 'HRManager'
        ? role
        : null;
    },
  );

  readonly canView = computed(() =>
    this.profile() !== null &&
    this.profile() === this.owner(),
  );

  readonly events = computed(() =>
    this.canView() ? this.records() : [],
  );

  readonly totalCount = computed(() =>
    this.canView() ? this.count() : 0,
  );

  readonly totalPages = computed(() =>
    Math.max(
      1,
      Math.min(
        100000,
        Math.ceil(
          this.totalCount() / this.pageSize,
        ),
      ),
    ),
  );

  constructor() {
    effect(() => {
      const profile = this.profile();

      untracked(() => {
        this.clearData();
        this.owner.set(profile);

        if (profile) {
          this.loadPage(1);
        }
      });
    });

    this.destroyRef.onDestroy(() => {
      this.generation++;
      this.request?.unsubscribe();
      this.closeDetails();
      this.cancelExport();
    });
  }

  applyFilters(): void {
    const role = this.role();

    if (
      !this.canView() ||
      !role ||
      this.loading()
    ) {
      return;
    }

    this.filterError.set('');

    const result = validateAuditFilters(
      this.draft,
      role,
    );

    if (!result.valid) {
      this.filterError.set(result.message);
      return;
    }

    this.appliedFilters.set(result.filters);
    this.loadPage(1);
  }

  clearFilters(): void {
    if (!this.canView() || this.loading()) {
      return;
    }

    this.draft = emptyAuditFilters();
    this.filterError.set('');
    this.appliedFilters.set({});
    this.loadPage(1);
  }

  refresh(): void {
    this.loadPage(this.page());
  }

  previousPage(): void {
    if (
      !this.loading() &&
      this.page() > 1
    ) {
      this.loadPage(this.page() - 1);
    }
  }

  nextPage(): void {
    if (
      !this.loading() &&
      this.page() < this.totalPages()
    ) {
      this.loadPage(this.page() + 1);
    }
  }

  exportCsv(): void {
    const profile = this.profile();

    if (
      !profile ||
      !this.canExport() ||
      this.loading() ||
      this.exportLoading()
    ) {
      return;
    }

    this.cancelExport();

    const generation = ++this.exportGeneration;
    const filters = this.appliedFilters();

    this.exportLoading.set(true);

    let received = false;

    const isCurrent = () =>
      this.profile() === profile &&
      this.owner() === profile &&
      this.canExport() &&
      this.exportGeneration === generation &&
      this.appliedFilters() === filters;

    this.exportRequest = this.api
      .exportAuditEvents({ ...filters })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: blob => {
          if (!isCurrent() || received) {
            return;
          }

          received = true;

          void (async () => {
            try {
              const valid = await isValidAuditCsv(blob);

              if (!isCurrent()) {
                return;
              }

              if (!valid) {
                this.exportError.set(
                  'The CSV response could not be verified.',
                );
                return;
              }

              downloadAuditCsv(blob);

              this.exportMessage.set(
                'CSV download requested.',
              );
            } catch {
              if (isCurrent()) {
                this.exportError.set(
                  'Unable to download the CSV file.',
                );
              }
            } finally {
              if (isCurrent()) {
                this.exportLoading.set(false);
              }
            }
          })();
        },

        error: error => {
          if (!isCurrent()) {
            return;
          }

          this.exportGeneration++;
          this.exportLoading.set(false);

          this.exportError.set(
            error?.status === 400
              ? 'Export request rejected. Narrow the filters and retry. The maximum is 10,000 records.'
              : this.requestError(error?.status),
          );
        },

        complete: () => {
          if (!isCurrent()) {
            return;
          }

          if (!received) {
            this.exportError.set(
              'No CSV response was received.',
            );
            this.exportLoading.set(false);
          }
        },
      });
  }

  private cancelExport(): void {
    this.exportGeneration++;
    this.exportRequest?.unsubscribe();
    this.exportRequest = null;

    this.exportLoading.set(false);
    this.exportError.set('');
    this.exportMessage.set('');
  }

  openDetails(eventId: string): void {
    const profile = this.profile();
    const role = this.role();

    if (
      !profile ||
      !role ||
      !this.canView() ||
      this.loading() ||
      !isAuditGuid(eventId) ||
      !this.events().some(
        event => event.eventId === eventId,
      )
    ) {
      return;
    }

    this.closeDetails();

    const generation = ++this.detailGeneration;

    this.selectedEventId.set(eventId);
    this.detailLoading.set(true);

    let received = false;

    const isCurrent = () =>
      this.profile() === profile &&
      this.owner() === profile &&
      this.detailGeneration === generation &&
      this.selectedEventId() === eventId;

    this.detailRequest = this.api
      .getAuditEvent(eventId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          if (!isCurrent()) {
            return;
          }

          received = true;

          if (
            !isValidAuditEvent(
              response,
              role,
              profile.userId,
            ) ||
            response.eventId.toLowerCase() !==
              eventId.toLowerCase()
          ) {
            this.detailRecord.set(null);
            this.detailError.set(
              'Audit details could not be verified.',
            );
            return;
          }

          this.detailRecord.set(response);
        },
        error: error => {
          if (!isCurrent()) {
            return;
          }

          this.detailRecord.set(null);
          this.detailLoading.set(false);

          this.detailError.set(
            error?.status === 404
              ? 'This audit event is unavailable.'
              : this.requestError(error?.status),
          );
        },
        complete: () => {
          if (!isCurrent()) {
            return;
          }

          if (!received) {
            this.detailError.set(
              'No audit detail response was received.',
            );
          }

          this.detailLoading.set(false);
        },
      });
  }

  retryDetails(): void {
    const eventId = this.selectedEventId();

    if (eventId && !this.detailLoading()) {
      this.openDetails(eventId);
    }
  }

  closeDetails(): void {
    this.detailGeneration++;
    this.detailRequest?.unsubscribe();
    this.detailRequest = null;

    this.selectedEventId.set(null);
    this.detailRecord.set(null);
    this.detailLoading.set(false);
    this.detailError.set('');
  }

  private loadPage(page: number): void {
    const profile = this.profile();
    const role = this.role();

    if (
      !profile ||
      !role ||
      profile !== this.owner() ||
      this.loading() ||
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 100000
    ) {
      return;
    }

    this.cancelExport();
    this.closeDetails();
    this.request?.unsubscribe();

    const generation = ++this.generation;

    this.records.set([]);
    this.count.set(0);
    this.error.set('');
    this.page.set(page);
    this.loading.set(true);

    let received = false;

    this.request = this.api.getAuditEvents({
      ...this.appliedFilters(),
      page,
      pageSize: this.pageSize,
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: response => {
        if (!this.isCurrent(profile, generation)) {
          return;
        }

        received = true;

        if (
          !isValidAuditList(
            response,
            role,
            page,
            this.pageSize,
            profile.userId,
          )
        ) {
          this.error.set(
            'Audit data could not be verified.',
          );
          return;
        }

        this.records.set(response.items);
        this.count.set(response.totalCount);
      },

      error: error => {
        if (!this.isCurrent(profile, generation)) {
          return;
        }

        this.records.set([]);
        this.count.set(0);
        this.loading.set(false);

        this.error.set(
          this.requestError(error?.status),
        );
      },

      complete: () => {
        if (!this.isCurrent(profile, generation)) {
          return;
        }

        if (!received) {
          this.error.set(
            'No audit response was received.',
          );
        }

        this.loading.set(false);
      },
    });
  }

  private isCurrent(
    profile: UserProfile,
    generation: number,
  ): boolean {
    return this.profile() === profile &&
      this.owner() === profile &&
      this.generation === generation;
  }

  private clearData(): void {
    this.cancelExport();
    this.closeDetails();
    this.generation++;
    this.request?.unsubscribe();
    this.request = null;

    this.records.set([]);
    this.count.set(0);
    this.page.set(1);
    this.appliedFilters.set({});
    this.draft = emptyAuditFilters();
    this.filterError.set('');
    this.loading.set(false);
    this.error.set('');
  }

  private requestError(status: unknown): string {
    switch (status) {
      case 0:
        return 'Unable to connect. Please retry.';
      case 400:
        return 'The audit request is invalid.';
      case 401:
        return 'Your session is no longer valid.';
      case 403:
        return 'You do not have permission to view audit events.';
      case 429:
        return 'Too many requests. Please try again shortly.';
      default:
        return 'Audit events could not be loaded. Please retry.';
    }
  }
}
