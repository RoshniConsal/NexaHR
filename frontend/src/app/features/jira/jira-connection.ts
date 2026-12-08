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

import { AuthService } from '../../core/auth/auth.service';
import { JiraApiService } from './jira-api.service';

import type {
  JiraConnection,
  UpdateJiraConnectionRequest,
} from './jira.models';

import {
  canManageJira,
  validVersion,
  validConnectionRequest,
} from './jira.validation';

@Component({
  selector: 'app-jira-connection',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './jira-connection.html',
  styleUrl: './jira-connection.scss',
})
export class JiraConnectionPage {
  private readonly auth = inject(AuthService);
  private readonly api = inject(JiraApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly actorId = this.auth.profile()?.userId;
  private destroyed = false;

  readonly authorized = computed(() => {
    const profile = this.auth.profile();

    return !!this.actorId
      && profile?.userId === this.actorId
      && profile.role === 'HRManager'
      && profile.isActive
      && profile.emailConfirmed;
  });

  readonly connection = signal<JiraConnection | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly confirmed = signal(false);

  readonly siteUrl = signal('');
  readonly projectKey = signal('');

  readonly busy = computed(
    () => this.loading() || this.saving(),
  );

  readonly manageable = computed(
    () => this.authorized()
      && canManageJira('HRManager', this.connection()),
  );

  readonly request = computed<UpdateJiraConnectionRequest | null>(() => {
    const connection = this.connection();

    if (!connection || !this.manageable()) {
      return null;
    }

    const version = connection.isConfigured
      ? connection.configurationVersion
      : 0;

    if (!validVersion(version, connection.isConfigured ? 1 : 0)) {
      return null;
    }

    return {
      siteUrl: this.siteUrl().trim(),
      projectKey: this.projectKey().trim(),
      expectedConfigurationVersion: version,
    };
  });

  readonly canSave = computed(() => {
    const request = this.request();
    const connection = this.connection();

    return !this.busy()
      && this.confirmed()
      && !!request
      && validConnectionRequest(request)
      && (
        !connection?.isConfigured
        || request.siteUrl !== connection.siteUrl
        || request.projectKey !== connection.projectKey
      );
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    void this.refresh();
  }

  private current(): boolean {
    return !this.destroyed && this.authorized();
  }

  private validResponse(value: JiraConnection): boolean {
    return !!value
      && typeof value.isConfigured === 'boolean'
      && typeof value.canManage === 'boolean'
      && typeof value.isStale === 'boolean'
      && typeof value.connectionStatus === 'string'
      && (
        !value.isConfigured
        || (
          !!value.connectionId
          && !!value.siteUrl
          && !!value.projectKey
          && validVersion(value.configurationVersion)
        )
      );
  }

  private apply(value: JiraConnection): void {
    this.connection.set(value);
    this.siteUrl.set(value.siteUrl ?? '');
    this.projectKey.set(value.projectKey ?? '');
    this.confirmed.set(false);
  }

  private message(error: unknown): string {
    const status = (error as { status?: number })?.status;

    switch (status) {
      case 401:
        return 'Your session is no longer valid. Please sign in again.';
      case 403:
        return 'You do not have permission to manage this integration.';
      case 409:
        return 'Configuration changed. Refresh before making another update.';
      case 429:
        return 'Jira request limit reached. Please try again later.';
      case 502:
      case 503:
      case 504:
        return 'Jira or its server configuration is currently unavailable.';
      default:
        return 'The Jira request could not be completed. Refresh and try again.';
    }
  }

  async refresh(): Promise<void> {
    if (!this.current() || this.busy()) return;

    this.loading.set(true);
    this.error.set('');
    this.notice.set('');
    this.connection.set(null);
    this.confirmed.set(false);
    this.siteUrl.set('');
    this.projectKey.set('');

    try {
      const result = await firstValueFrom(
        this.api.getConnection(),
      );

      if (!this.current()) return;

      if (!this.validResponse(result)) {
        throw new Error('Invalid connection response');
      }

      this.apply(result);
    } catch (error) {
      if (this.current()) {
        this.error.set(this.message(error));
      }
    } finally {
      this.loading.set(false);
    }
  }

  changeSiteUrl(value: string): void {
    this.siteUrl.set(value);
    this.confirmed.set(false);
  }

  changeProjectKey(value: string): void {
    this.projectKey.set(value);
    this.confirmed.set(false);
  }

  async save(): Promise<void> {
    const request = this.request();

    if (!this.current() || !request || !this.canSave()) return;

    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.confirmed.set(false);

    try {
      const result = await firstValueFrom(
        this.api.updateConnection(request),
      );

      if (!this.current()) return;

      if (
        !this.validResponse(result)
        || !result.isConfigured
        || !validVersion(result.configurationVersion)
        || result.configurationVersion <= request.expectedConfigurationVersion
      ) {
        throw new Error('Unexpected configuration response');
      }

      this.apply(result);

      this.notice.set(
        'Configuration saved. Synchronization status is shown separately.',
      );
    } catch (error) {
      if (this.current()) {
        this.connection.set(null);
        this.error.set(
          this.message(error)
          + ' Refresh the connection before submitting another update.',
        );
      }
    } finally {
      this.saving.set(false);
    }
  }
}
