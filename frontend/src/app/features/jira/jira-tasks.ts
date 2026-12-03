import {
  Component, DestroyRef, computed, inject, signal,
} from '@angular/core';

import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../core/auth/auth.service';
import { JiraApiService } from './jira-api.service';

import type {
  JiraConnection,
  JiraTask,
  JiraTasksResponse,
  JiraSyncRun,
  CreateJiraSyncRunRequest,
} from './jira.models';

import {
  canReadJiraTasks,
  validVersion,
  validSyncRequest,
  safeJiraUrl,
} from './jira.validation';

@Component({
  selector: 'app-jira-tasks',
  standalone: true,
  imports: [DatePipe, FormsModule],
  templateUrl: './jira-tasks.html',
  styleUrl: './jira-tasks.scss',
})
export class JiraTasksPage {
  private readonly auth = inject(AuthService);
  private readonly api = inject(JiraApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly actorId = this.auth.profile()?.userId;
  private readonly initialRole = this.auth.profile()?.role;

  private destroyed = false;

  readonly role = computed(() => {
    const profile = this.auth.profile();

    if (
      !this.actorId ||
      profile?.userId !== this.actorId ||
      profile.role !== this.initialRole ||
      !profile.isActive ||
      !profile.emailConfirmed ||
      !canReadJiraTasks(profile.role)
    ) return '';

    return profile.role;
  });

  readonly authorized = computed(() => !!this.role());

  readonly connection = signal<JiraConnection | null>(null);
  readonly response = signal<JiraTasksResponse | null>(null);
  readonly activeRun = signal<JiraSyncRun | null>(null);

  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly confirmed = signal(false);

  readonly page = signal(1);
  readonly pageSize = 20;

  readonly running = computed(() => {
    const status =
      this.activeRun()?.status ??
      this.response()?.latestSyncRun?.status;

    return status === 'Pending' || status === 'Running';
  });

  readonly syncRequest =
    computed<CreateJiraSyncRunRequest | null>(() => {
      const data = this.response();

      if (
        !this.authorized() ||
        !data ||
        data.connectionStatus !== 'Configured' ||
        data.isMappingRequired
      ) return null;

      if (this.role() === 'HRManager') {
        const connection = this.connection();

        if (
          !connection?.isConfigured ||
          !connection.canManage ||
          !validVersion(connection.configurationVersion)
        ) return null;

        return {
          scope: 'Project',
          expectedConfigurationVersion:
            connection.configurationVersion,
        };
      }

      const run = data.latestSyncRun;

      if (
        run?.scope !== 'Employee' ||
        !validVersion(run.configurationVersion) ||
        !validVersion(run.mappingVersion)
      ) return null;

      return {
        scope: 'Employee',
        expectedConfigurationVersion:
          run.configurationVersion,
        expectedMappingVersion: run.mappingVersion,
      };
    });

  readonly canSync = computed(() => {
    const request = this.syncRequest();

    return !this.busy()
      && !this.running()
      && this.confirmed()
      && !!request
      && validSyncRequest(
        this.role(),
        this.connection()?.canManage === true,
        request,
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

  private message(error: unknown): string {
    switch ((error as { status?: number })?.status) {
      case 401:
        return 'Session expired. Please sign in again.';
      case 403:
        return 'Jira access or employee disclosure is not permitted.';
      case 404:
        return 'The requested synchronization run is unavailable.';
      case 409:
        return 'Configuration, mapping or synchronization state changed. Reload tasks.';
      case 429:
        return 'Jira request limit reached. Try again later.';
      case 502:
      case 503:
      case 504:
        return 'Jira is temporarily unavailable.';
      default:
        return 'Unable to complete the Jira request.';
    }
  }

  private async loadTasks(
    page: number,
    runId?: string,
  ): Promise<void> {
    const result = await firstValueFrom(
      this.api.getTasks({
        page,
        pageSize: this.pageSize,
        runId,
      }),
    );

    if (!this.current()) return;

    if (
      !result ||
      result.page !== page ||
      !Array.isArray(result.tasks) ||
      !Number.isSafeInteger(result.totalCount) ||
      result.totalCount < 0 ||
      typeof result.isStale !== 'boolean' ||
      typeof result.isMappingRequired !== 'boolean'
    ) throw new Error('Invalid Jira task response');

    if (
      runId &&
      result.requestedSyncRun?.runId !== runId
    ) throw new Error('Unexpected sync run');

    const expectedScope =
      this.role() === 'HRManager' ? 'Project' : 'Employee';

    for (const run of [
      result.latestSyncRun,
      result.requestedSyncRun,
    ]) {
      if (run && run.scope !== expectedScope) {
        throw new Error('Unexpected synchronization scope');
      }
    }

    this.response.set(result);
    this.page.set(page);

    this.activeRun.set(
      result.requestedSyncRun ??
      result.latestSyncRun ??
      null,
    );
  }

  async refresh(): Promise<void> {
    if (!this.current() || this.busy()) return;

    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    this.confirmed.set(false);
    this.response.set(null);
    this.connection.set(null);
    this.activeRun.set(null);

    try {
      if (this.role() === 'HRManager') {
        const connection = await firstValueFrom(
          this.api.getConnection(),
        );

        if (!this.current()) return;

        this.connection.set(connection);
      }

      await this.loadTasks(1);
    } catch (error) {
      if (this.current()) {
        this.response.set(null);
        this.error.set(this.message(error));
      }
    } finally {
      this.busy.set(false);
    }
  }

  async changePage(page: number): Promise<void> {
    if (
      !this.current() ||
      this.busy() ||
      page < 1 ||
      (page - 1) * this.pageSize >=
        (this.response()?.totalCount ?? 0)
    ) return;

    this.busy.set(true);
    this.error.set('');
    this.confirmed.set(false);

    try {
      await this.loadTasks(page);
    } catch (error) {
      if (this.current()) {
        this.response.set(null);
        this.error.set(this.message(error));
      }
    } finally {
      this.busy.set(false);
    }
  }

  async synchronize(): Promise<void> {
    const request = this.syncRequest();

    if (!this.current() || !request || !this.canSync()) {
      return;
    }

    this.busy.set(true);
    this.confirmed.set(false);
    this.error.set('');
    this.notice.set('');

    try {
      const result = await firstValueFrom(
        this.api.createSyncRun(request),
      );

      if (!this.current()) return;

      if (
        !result.runId ||
        result.scope !== request.scope ||
        result.configurationVersion !==
          request.expectedConfigurationVersion ||
        (request.scope === 'Employee' &&
          result.mappingVersion !==
            request.expectedMappingVersion)
      ) throw new Error('Unexpected sync response');

      this.activeRun.set(result);

      this.notice.set(
        'Synchronization request accepted. Check its status for the final result.',
      );

      await this.loadTasks(1, result.runId);
    } catch (error) {
      if (this.current()) {
        this.response.set(null);
        this.error.set(
          this.message(error) +
          ' Reload tasks before submitting another request.',
        );
      }
    } finally {
      this.busy.set(false);
    }
  }

  async checkRun(): Promise<void> {
    const run = this.activeRun();

    if (!this.current() || !run || this.busy()) return;

    this.busy.set(true);
    this.error.set('');
    this.confirmed.set(false);

    try {
      await this.loadTasks(this.page(), run.runId);
    } catch (error) {
      if (this.current()) {
        this.response.set(null);
        this.error.set(this.message(error));
      }
    } finally {
      this.busy.set(false);
    }
  }

  taskLink(task: JiraTask): string | null {
    const link = safeJiraUrl(
      task.openInJiraUrl,
      task.issueKey,
    );

    if (!link) return null;

    try {
      const url = new URL(link);

      if (this.role() === 'HRManager') {
        const site = this.connection()?.siteUrl;

        return site &&
          url.origin === new URL(site).origin
          ? link : null;
      }

      // Employee has no connection API permission.
      // Accept only backend-provided Jira Cloud links.
      return url.hostname.endsWith('.atlassian.net')
        && !url.port ? link : null;
    } catch {
      return null;
    }
  }
}
