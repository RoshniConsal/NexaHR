import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import {
  VACANCY_STATUSES,
  type VacancyListItem,
  type VacancyQuery,
  type VacancyStatus,
} from './vacancy.models';
import { VacancyService } from './vacancy.service';

@Component({
  selector: 'app-vacancy-list',
  imports: [FormsModule, DatePipe, RouterLink],
  templateUrl: './vacancy-list.html',
  styleUrl: './vacancy-list.scss',
})
export class VacancyList {
  private readonly api = inject(VacancyService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  private request?: Subscription;
  private activeQuery: VacancyQuery = {};

  readonly statuses = VACANCY_STATUSES;
  readonly vacancies = signal<VacancyListItem[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly totalCount = signal(0);

  readonly isHr = computed(() => this.auth.profile()?.role === 'HRManager');

  readonly isCeo = computed(() => this.auth.profile()?.role === 'CEO');

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize())));

  search = '';
  status: VacancyStatus | '' = '';

  constructor() {
    if (this.isCeo()) {
      this.status = 'PendingApproval';
      this.activeQuery = { status: 'PendingApproval' };
    }

    this.load(1);
  }

  applyFilters(): void {
    this.activeQuery = {
      search: this.search.trim() || undefined,
      status: this.status || undefined,
    };

    this.load(1);
  }

  clearFilters(): void {
    this.search = '';
    this.status = '';
    this.applyFilters();
  }

  retry(): void {
    this.load(this.page());
  }

  changePage(page: number): void {
    if (page >= 1 && page <= this.totalPages()) {
      this.load(page);
    }
  }

  statusLabel(status: VacancyStatus): string {
    return status === 'PendingApproval' ? 'Pending approval' : status;
  }

  employmentLabel(value: string): string {
    return value.replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  private load(page: number): void {
    this.request?.unsubscribe();

    this.loading.set(true);
    this.error.set('');
    this.vacancies.set([]);
    this.page.set(page);

    this.request = this.api
      .list({
        ...this.activeQuery,
        page,
        pageSize: this.pageSize(),
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.vacancies.set(response.items);
          this.page.set(response.page);
          this.pageSize.set(response.pageSize);
          this.totalCount.set(response.totalCount);
          this.loading.set(false);
        },
        error: (error: HttpErrorResponse) => {
          this.totalCount.set(0);
          this.loading.set(false);

          this.error.set(
            error.status === 403
              ? 'You do not have permission to view vacancies.'
              : 'Unable to load vacancies. Please try again.',
          );
        },
      });
  }
}
