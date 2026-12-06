import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { icons } from '../../../../core/ui/icon-paths';
import { roleLabel } from '../../../../core/layout/workspace-navigation';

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

import type { Subscription } from 'rxjs';

import {
  APP_ROLES,
  type UserProfile,
} from '../../../../core/auth/auth.models';

import {
  AuthService,
} from '../../../../core/auth/auth.service';

import {
  DashboardApiService,
} from '../../services/dashboard-api.service';

import type {
  DashboardMetric,
  DashboardResponse,
  PendingActionsResponse,
} from '../../models/dashboard.models';

import {
  ROLE_DESCRIPTIONS,
  ROLE_METRICS,
  ROLE_TITLES,
} from './dashboard-metrics';

import {
  ROLE_ACTIONS,
  isValidPendingActionsResponse,
} from './dashboard-actions';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DatePipe, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  readonly icons = icons;
  readonly roleLabel = roleLabel;
  private readonly auth = inject(AuthService);
  private readonly api = inject(DashboardApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly response =
    signal<DashboardResponse | null>(null);

  private readonly owner =
    signal<UserProfile | null>(null);

  private request: Subscription | null = null;
  private generation = 0;

  private readonly pendingResponse =
    signal<PendingActionsResponse | null>(null);

  private pendingRequest: Subscription | null = null;
  private pendingGeneration = 0;

  readonly pendingLoading = signal(false);
  readonly pendingError = signal('');

  readonly pendingData = computed(() => {
    const profile = this.profile();

    return profile && profile === this.owner()
      ? this.pendingResponse()
      : null;
  });

  readonly pendingActions = computed(() => {
    const profile = this.profile();
    const response = this.pendingData();

    if (!profile || !response) {
      return [];
    }

    return ROLE_ACTIONS[profile.role].flatMap(definition => {
      const action = response.actions.find(
        item => item.key === definition.key,
      );

      return action
        ? [{
            ...definition,
            destination: action.deepLink === null || action.deepLink === definition.destination
              ? definition.destination
              : null,
            count: action.count,
            status: action.status,
          }]
        : [];
    });
  });

  readonly totalPendingActions = computed(
    () => this.pendingData()?.totalPendingActions ?? null,
  );

  readonly profile = computed(() => {
    const profile = this.auth.profile();

    if (
      !profile ||
      !profile.isActive ||
      !profile.emailConfirmed ||
      !APP_ROLES.includes(profile.role)
    ) {
      return null;
    }

    return profile;
  });

  readonly loading = signal(false);
  readonly error = signal('');

  readonly title = computed(() => {
    const profile = this.profile();

    return profile
      ? ROLE_TITLES[profile.role]
      : 'Dashboard';
  });

  readonly description = computed(() => {
    const profile = this.profile();

    return profile
      ? ROLE_DESCRIPTIONS[profile.role]
      : '';
  });

  readonly data = computed(() => {
    const profile = this.profile();

    return profile && profile === this.owner()
      ? this.response()
      : null;
  });

  readonly metrics = computed(() => {
    const profile = this.profile();
    const response = this.data();

    if (!profile || !response) {
      return [];
    }

    return ROLE_METRICS[profile.role].flatMap(definition => {
      const metric = response.metrics.find(
        item => item.key === definition.key,
      );

      return metric
        ? [{
            ...definition,
            value: metric.value,
            status: metric.status,
          }]
        : [];
    });
  });

  constructor() {
    effect(() => {
      const profile = this.profile();

      untracked(() => {
        this.clearData();
        this.owner.set(profile);

        if (profile) {
          this.load();
          this.loadPendingActions();
        }
      });
    });

    this.destroyRef.onDestroy(() => {
      this.generation++;
      this.pendingGeneration++;

      this.request?.unsubscribe();
      this.pendingRequest?.unsubscribe();
    });
  }

  load(): void {
    const profile = this.profile();

    if (
      !profile ||
      profile !== this.owner() ||
      this.loading()
    ) {
      return;
    }

    this.request?.unsubscribe();

    const generation = ++this.generation;

    this.response.set(null);
    this.error.set('');
    this.loading.set(true);

    this.request = this.api.getDashboard()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          if (!this.isCurrent(profile, generation)) {
            return;
          }

          this.loading.set(false);

          if (!this.isValidResponse(response, profile)) {
            this.error.set(
              'Dashboard data could not be verified.',
            );
            return;
          }

          this.response.set(response);
        },
        error: error => {
          if (!this.isCurrent(profile, generation)) {
            return;
          }

          this.loading.set(false);
          this.response.set(null);

          this.error.set(
            this.requestError(error?.status),
          );
        },
        complete: () => {
          if (this.isCurrent(profile, generation)) {
            this.loading.set(false);

            if (!this.response() && !this.error()) {
              this.error.set(
                'No dashboard response was received.',
              );
            }
          }
        },
      });
  }

  refreshAll(): void {
    this.load();
    this.loadPendingActions();
  }

  loadPendingActions(): void {
    const profile = this.profile();

    if (
      !profile ||
      profile !== this.owner() ||
      this.pendingLoading()
    ) {
      return;
    }

    this.pendingRequest?.unsubscribe();

    const generation = ++this.pendingGeneration;

    this.pendingResponse.set(null);
    this.pendingError.set('');
    this.pendingLoading.set(true);

    this.pendingRequest = this.api.getPendingActions()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          if (!this.isPendingCurrent(profile, generation)) {
            return;
          }

          this.pendingLoading.set(false);

          if (
            !isValidPendingActionsResponse(
              response,
              profile.role,
            )
          ) {
            this.pendingError.set(
              'Pending action data could not be verified.',
            );
            return;
          }

          this.pendingResponse.set(response);
        },

        error: error => {
          if (!this.isPendingCurrent(profile, generation)) {
            return;
          }

          this.pendingLoading.set(false);
          this.pendingResponse.set(null);

          this.pendingError.set(
            this.pendingRequestError(error?.status),
          );
        },

        complete: () => {
          if (!this.isPendingCurrent(profile, generation)) {
            return;
          }

          this.pendingLoading.set(false);

          if (
            !this.pendingResponse() &&
            !this.pendingError()
          ) {
            this.pendingError.set(
              'No pending action response was received.',
            );
          }
        },
      });
  }

  private isPendingCurrent(
    profile: UserProfile,
    generation: number,
  ): boolean {
    return (
      generation === this.pendingGeneration &&
      profile === this.profile() &&
      profile === this.owner()
    );
  }

  private pendingRequestError(status: number): string {
    switch (status) {
      case 0:
        return 'Unable to connect. Check your connection and retry.';
      case 401:
        return 'Your session is no longer valid. Please sign in.';
      case 403:
        return 'You do not have permission to view these pending actions.';
      case 429:
        return 'Too many requests. Please try again shortly.';
      default:
        return 'Pending actions could not be loaded. Please retry.';
    }
  }

  private clearData(): void {
    this.generation++;
    this.request?.unsubscribe();
    this.request = null;

    this.pendingGeneration++;
    this.pendingRequest?.unsubscribe();
    this.pendingRequest = null;

    this.pendingResponse.set(null);
    this.pendingLoading.set(false);
    this.pendingError.set('');

    this.response.set(null);
    this.owner.set(null);
    this.loading.set(false);
    this.error.set('');
  }

  private isCurrent(
    profile: UserProfile,
    generation: number,
  ): boolean {
    return (
      generation === this.generation &&
      profile === this.profile() &&
      profile === this.owner()
    );
  }

  private isValidResponse(
    response: DashboardResponse,
    profile: UserProfile,
  ): boolean {
    if (
      !response ||
      response.role !== profile.role ||
      typeof response.generatedAtUtc !== 'string' ||
      !Number.isFinite(Date.parse(response.generatedAtUtc)) ||
      typeof response.isPartial !== 'boolean' ||
      !Array.isArray(response.metrics) ||
      !Array.isArray(response.pendingIntegrations) ||
      !response.pendingIntegrations.every(
        item => typeof item === 'string',
      )
    ) {
      return false;
    }

    const allowed = new Set(
      ROLE_METRICS[profile.role].map(item => item.key),
    );

    const seen = new Set<string>();

    for (const metric of response.metrics) {
      if (
        !this.isValidMetric(metric) ||
        !allowed.has(metric.key) ||
        seen.has(metric.key)
      ) {
        return false;
      }

      seen.add(metric.key);
    }

    return true;
  }

  private isValidMetric(
    metric: DashboardMetric,
  ): boolean {
    if (
      !metric ||
      typeof metric.key !== 'string' ||
      typeof metric.label !== 'string'
    ) {
      return false;
    }

    if (metric.status === 'unavailable') {
      return metric.value === null;
    }

    if (
      metric.status !== 'available' &&
      metric.status !== 'stale'
    ) {
      return false;
    }

    return (
      typeof metric.value === 'number' &&
      Number.isSafeInteger(metric.value) &&
      metric.value >= 0
    );
  }

  private requestError(status: number): string {
    switch (status) {
      case 0:
        return 'Unable to connect. Check your connection and retry.';
      case 401:
        return 'Your session is no longer valid. Please sign in.';
      case 403:
        return 'You do not have permission to view this dashboard.';
      case 429:
        return 'Too many requests. Please try again shortly.';
      default:
        return 'Dashboard data could not be loaded. Please retry.';
    }
  }
}
