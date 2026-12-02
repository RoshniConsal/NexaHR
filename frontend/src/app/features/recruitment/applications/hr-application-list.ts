import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, OnDestroy, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';

import { ApplicationListItem } from './application.models';
import { ApplicationService } from './application.service';
import {
  APPLICATION_STAGES,
  applicationStageLabel,
  applicationStageTone,
} from './application-stages';

@Component({
  selector: 'app-hr-application-list',
  standalone: true,
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './hr-application-list.html',
  styleUrl: './hr-application-list.scss',
})
export class HrApplicationList implements OnInit, OnDestroy {
  private readonly auth = inject(AuthService);
  private readonly service = inject(ApplicationService);
  private readonly initialUserId = this.auth.profile()?.userId;

  private request?: Subscription;

  readonly items = signal<ApplicationListItem[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');

  readonly page = signal(1);
  readonly pageSize = 20;
  readonly totalCount = signal(0);

  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / this.pageSize)));

  readonly search = signal('');
  readonly stage = signal('');

  private activeSearch = '';
  private activeStage = '';

  readonly stages = APPLICATION_STAGES;
  readonly stageLabel = applicationStageLabel;
  readonly stageTone = applicationStageTone;

  constructor() {
    effect(() => {
      if (!this.hasSession()) {
        this.request?.unsubscribe();
        this.items.set([]);
        this.totalCount.set(0);
        this.loading.set(false);
        this.error.set('');
        this.search.set('');
        this.stage.set('');
        this.activeSearch = '';
        this.activeStage = '';
      }
    });
  }

  hasSession(): boolean {
    const profile = this.auth.profile();

    return Boolean(
      this.initialUserId &&
      this.auth.isAuthenticated() &&
      profile?.userId === this.initialUserId &&
      profile.role === 'HRManager' &&
      profile.isActive &&
      profile.emailConfirmed,
    );
  }

  ngOnInit(): void {
    this.load(1);
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }

  applyFilters(): void {
    if (!this.hasSession()) return;

    const search = this.search().trim();
    const stage = this.stage();

    if (search.length > 200) {
      this.error.set('Search must contain no more than 200 characters.');
      return;
    }

    if (stage && !this.stages.some((value) => value === stage)) {
      this.error.set('Select a valid application stage.');
      return;
    }

    this.activeSearch = search;
    this.activeStage = stage;
    this.load(1);
  }

  clearFilters(): void {
    this.search.set('');
    this.stage.set('');
    this.applyFilters();
  }

  refresh(): void {
    this.load(this.page());
  }

  previous(): void {
    if (!this.loading() && this.page() > 1) {
      this.load(this.page() - 1);
    }
  }

  next(): void {
    if (!this.loading() && this.page() < this.totalPages()) {
      this.load(this.page() + 1);
    }
  }

  private load(page: number): void {
    if (!this.hasSession()) return;

    this.request?.unsubscribe();

    this.page.set(page);
    this.items.set([]);
    this.error.set('');
    this.loading.set(true);

    this.request = this.service
      .list({
        page,
        pageSize: this.pageSize,
        search: this.activeSearch || undefined,
        stage: this.activeStage || undefined,
      })
      .subscribe({
        next: (response) => {
          if (!this.hasSession()) return;

          this.loading.set(false);

          if (
            !Array.isArray(response?.items) ||
            response.page !== page ||
            response.pageSize !== this.pageSize ||
            !Number.isInteger(response.totalCount) ||
            response.totalCount < 0 ||
            response.items.length > this.pageSize ||
            response.items.length > response.totalCount ||
            response.items.some((item) => !item.applicationId || !item.candidateUserId)
          ) {
            this.totalCount.set(0);
            this.error.set('The application response could not be verified.');
            return;
          }

          this.totalCount.set(response.totalCount);

          const lastPage = this.totalPages();

          if (page > lastPage) {
            this.load(lastPage);
            return;
          }

          this.items.set(response.items);
        },
        error: (error: HttpErrorResponse) => {
          if (!this.hasSession()) return;

          this.loading.set(false);
          this.items.set([]);
          this.totalCount.set(0);

          this.error.set(
            error.status === 403
              ? 'You do not have permission to view applications.'
              : 'Unable to retrieve applications. Please try again.',
          );
        },
      });
  }
}
