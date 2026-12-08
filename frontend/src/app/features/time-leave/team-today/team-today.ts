import {
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';

import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';

import { TeamTodayApiService } from './team-today-api.service';

import {
  TEAM_STATUSES,
  teamStatusLabel,
} from './team-today.models';

import type {
  TeamStatus,
  TeamTodayResponse,
} from './team-today.models';

@Component({
  selector: 'app-team-today',
  standalone: true,
  imports: [DatePipe, FormsModule],
  templateUrl: './team-today.html',
  styleUrl: './team-today.scss',
})
export class TeamToday {
  private readonly auth = inject(AuthService);
  private readonly api = inject(TeamTodayApiService);
  private readonly destroyRef = inject(DestroyRef);

  private destroyed = false;

  readonly statuses = TEAM_STATUSES;
  readonly label = teamStatusLabel;

  readonly result = signal<TeamTodayResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');

  readonly search = signal('');
  readonly status = signal<TeamStatus | ''>('');

  readonly appliedSearch = signal('');
  readonly appliedStatus = signal<TeamStatus | ''>('');

  readonly page = signal(1);
  readonly pageSize = 20;

  readonly canAccess = computed(() => {
    const profile = this.auth.profile();

    return !!profile
      && profile.role === 'HRManager'
      && profile.isActive
      && profile.emailConfirmed;
  });

  readonly visibleResult = computed(() =>
    this.canAccess() ? this.result() : null,
  );

  readonly metrics = computed(() => {
    const counts = this.visibleResult()?.counts;

    if (!counts) {
      return [];
    }

    return [
      { label: 'Total employees', value: counts.totalEmployees },
      { label: 'Clocked in', value: counts.clockedIn },
      { label: 'Clocked out', value: counts.clockedOut },
      { label: 'On approved leave', value: counts.onApprovedLeave },
      { label: 'Not clocked in', value: counts.notClockedIn },
      { label: 'Non-working day', value: counts.nonWorkingDay },
      { label: 'Late arrivals', value: counts.lateCount },
      {
        label: 'Attendance exceptions',
        value: counts.attendanceExceptionCount,
      },
    ];
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    void this.refresh();
  }

  async refresh(): Promise<void> {
    if (this.loading()) {
      return;
    }

    this.result.set(null);
    this.error.set('');

    if (!this.canAccess()) {
      this.error.set('Team attendance access is unavailable.');
      return;
    }

    const userId = this.auth.profile()!.userId;

    this.loading.set(true);

    try {
      const result = await firstValueFrom(
        this.api.getTeamToday({
          search: this.appliedSearch() || undefined,
          status: this.appliedStatus() || undefined,
          page: this.page(),
          pageSize: this.pageSize,
        }),
      );

      if (
        this.destroyed
        || !this.canAccess()
        || this.auth.profile()?.userId !== userId
      ) {
        return;
      }

      if (
        !Array.isArray(result.members)
        || !result.counts
        || result.page !== this.page()
        || result.pageSize !== this.pageSize
        || result.totalCount !== result.counts.totalEmployees
      ) {
        throw new Error('Invalid team attendance response.');
      }

      this.result.set(result);
    } catch (error) {
      if (this.destroyed) {
        return;
      }

      const failure = error as {
        status?: number;
        error?: { message?: unknown };
      };

      this.error.set(
        failure.status === 0
          ? 'Cannot connect to the server. Please retry.'
          : typeof failure.error?.message === 'string'
            ? failure.error.message
            : 'Unable to load team attendance. Please retry.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  async applyFilters(): Promise<void> {
    if (this.loading()) {
      return;
    }

    const search = this.search().trim();
    const status = this.status();

    if (
      search.length > 150
      || /[\u0000-\u001f\u007f-\u009f]/.test(search)
      || (status && !this.statuses.includes(status))
    ) {
      this.error.set('Select valid search filters.');
      return;
    }

    this.appliedSearch.set(search);
    this.appliedStatus.set(status);
    this.page.set(1);

    await this.refresh();
  }

  async clearFilters(): Promise<void> {
    this.search.set('');
    this.status.set('');

    await this.applyFilters();
  }

  async changePage(page: number): Promise<void> {
    const result = this.visibleResult();

    if (
      !result
      || this.loading()
      || page < 1
      || (page - 1) * this.pageSize >= result.totalCount
    ) {
      return;
    }

    this.page.set(page);

    await this.refresh();
  }
}
