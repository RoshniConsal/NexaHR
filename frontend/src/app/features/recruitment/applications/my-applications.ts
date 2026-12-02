import { Component, DestroyRef, effect, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { ApplicationService } from './application.service';
import { ApplicationListItem } from './application.models';
import {
  APPLICATION_STAGES,
  applicationStageLabel,
  applicationStageTone,
} from './application-stages';

@Component({
  selector: 'app-my-applications',
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './my-applications.html',
  styleUrl: './my-applications.scss',
})
export class MyApplications {
  private readonly auth = inject(AuthService);
  private readonly api = inject(ApplicationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly userId = this.auth.profile()?.userId;
  private request?: Subscription;

  readonly items = signal<ApplicationListItem[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly search = signal('');
  readonly stage = signal('');
  readonly page = signal(1);
  readonly totalCount = signal(0);
  readonly pageSize = 20;

  readonly stages = APPLICATION_STAGES;
  readonly stageLabel = applicationStageLabel;
  readonly stageTone = applicationStageTone;

  constructor() {
    effect(() => {
      if (!this.hasSession()) {
        this.request?.unsubscribe();
        this.items.set([]);
        this.totalCount.set(0);
        this.search.set('');
        this.stage.set('');
        this.loading.set(false);
        this.error.set('');
      }
    });

    this.destroyRef.onDestroy(() => this.request?.unsubscribe());
    this.load();
  }

  private hasSession(): boolean {
    const p = this.auth.profile();

    return !!(
      this.userId &&
      this.auth.isAuthenticated() &&
      p?.userId === this.userId &&
      p.role === 'Candidate' &&
      p.isActive &&
      p.emailConfirmed
    );
  }

  load(page = 1): void {
    if (!this.hasSession()) return;

    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set('');
    this.items.set([]);
    this.totalCount.set(0);

    this.request = this.api
      .list({
        page,
        pageSize: this.pageSize,
        search: this.search().trim().slice(0, 200),
        stage: this.stage(),
      })
      .subscribe({
        next: (response) => {
          if (!this.hasSession()) return;

          this.items.set(response.items);
          this.page.set(response.page);
          this.totalCount.set(response.totalCount);
          this.loading.set(false);
        },
        error: () => {
          if (!this.hasSession()) return;

          this.loading.set(false);
          this.error.set('Unable to load your applications. Please try again.');
        },
      });
  }

  clearFilters(): void {
    this.search.set('');
    this.stage.set('');
    this.load();
  }
}
