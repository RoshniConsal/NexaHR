import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { Subscription } from 'rxjs';

import { BRAND } from '../../../core/config/brand';

import {
  EMPLOYMENT_TYPES,
  EMPLOYMENT_TYPE_LABELS,
  WORK_MODES,
  EmploymentType,
  WorkMode,
  PublicJobQuery,
  PublicJobListItem,
} from './public-jobs.models';

import { PublicJobsService } from './public-jobs.service';

@Component({
  selector: 'app-careers',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './careers.html',
  styleUrl: './careers.scss',
})
export class Careers implements OnInit {
  private readonly api = inject(PublicJobsService);
  private readonly destroyRef = inject(DestroyRef);

  private request?: Subscription;
  private activeQuery: PublicJobQuery = {};

  readonly brand = BRAND;
  readonly employmentTypes = EMPLOYMENT_TYPES;
  readonly workModes = WORK_MODES;

  search = '';
  employmentType: EmploymentType | '' = '';
  workMode: WorkMode | '' = '';

  readonly jobs = signal<PublicJobListItem[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly totalCount = signal(0);

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize())));

  ngOnInit(): void {
    this.load(1);
  }

  employmentLabel(value: string): string {
    return EMPLOYMENT_TYPE_LABELS[value as EmploymentType] ?? value;
  }

  applyFilters(): void {
    this.activeQuery = {
      search: this.search.trim(),
      employmentType: this.employmentType || undefined,
      workMode: this.workMode || undefined,
    };

    this.load(1);
  }

  clearFilters(): void {
    this.search = '';
    this.employmentType = '';
    this.workMode = '';
    this.activeQuery = {};
    this.load(1);
  }

  previousPage(): void {
    if (!this.loading() && this.page() > 1) {
      this.load(this.page() - 1);
    }
  }

  nextPage(): void {
    if (!this.loading() && this.page() < this.totalPages()) {
      this.load(this.page() + 1);
    }
  }

  retry(): void {
    this.load(this.page());
  }

  private load(page: number): void {
    this.request?.unsubscribe();

    this.loading.set(true);
    this.error.set('');
    this.jobs.set([]);
    this.page.set(page);

    this.request = this.api
      .list({
        ...this.activeQuery,
        page,
        pageSize: 20,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          this.jobs.set(response.items);
          this.page.set(response.page);
          this.pageSize.set(response.pageSize);
          this.totalCount.set(response.totalCount);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.totalCount.set(0);

          this.error.set(
            error instanceof HttpErrorResponse && error.status === 0
              ? 'Unable to connect. Check your connection and try again.'
              : 'Job opportunities could not be loaded. Please try again.',
          );

          this.loading.set(false);
        },
      });
  }
}
