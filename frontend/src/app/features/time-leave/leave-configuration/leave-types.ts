import {
  Component,
  computed,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { DatePipe } from '@angular/common';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';

import {
  LeaveConfigurationApiService,
} from './leave-configuration-api.service';

import type {
  LeaveType,
  LeaveTypeChange,
} from './leave-configuration.models';

import {
  validLeaveTypeName,
  validDescription,
  validLeaveTypeReason,
} from './leave-configuration.validation';

import {
  validRowVersion,
} from '../attendance-corrections/attendance-correction.validation';

type EditorMode = 'create' | 'edit' | 'archive';

@Component({
  selector: 'app-leave-types',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './leave-types.html',
  styleUrl: './leave-types.scss',
})
export class LeaveTypes {
  private readonly api = inject(LeaveConfigurationApiService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  private destroyed = false;

  readonly allowed = computed(() => {
    const profile = this.auth.profile();

    return !!profile
      && profile.isActive
      && profile.emailConfirmed
      && profile.role === 'HRManager';
  });

  readonly rows = signal<LeaveType[]>([]);
  readonly includeArchived = signal(false);
  readonly search = signal('');
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly result = signal<LeaveTypeChange | null>(null);

  readonly mode = signal<EditorMode | null>(null);
  readonly selected = signal<LeaveType | null>(null);

  name = '';
  description = '';
  isPaid = true;
  reason = '';

  readonly busy = computed(
    () => this.loading() || this.saving(),
  );

  readonly filtered = computed(() => {
    const query = this.search().trim().toLowerCase();

    return this.rows().filter(row =>
      row.name.toLowerCase().includes(query)
      || (row.description ?? '').toLowerCase().includes(query),
    );
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
    });

    void this.load();
  }

  private actor(): string | null {
    return this.allowed()
      ? this.auth.profile()?.userId ?? null
      : null;
  }

  private current(actor: string): boolean {
    return !this.destroyed && this.actor() === actor;
  }

  private failure(error: unknown): string {
    const status = (error as { status?: number })?.status;

    if (status === 409) {
      return 'The record changed or conflicts with an existing policy. Refresh before trying again.';
    }

    if (status === 403 || status === 401) {
      return 'You are not authorized to perform this operation.';
    }

    if (status === 400) {
      return 'The submitted values were rejected. Review the form.';
    }

    return 'The operation could not be verified. Refresh before retrying.';
  }

  async load(): Promise<void> {
    const actor = this.actor();

    if (!actor || this.destroyed) {
      this.rows.set([]);
      return;
    }

    if (this.loading()) return;

    this.loading.set(true);
    this.error.set('');
    this.rows.set([]);

    try {
      const rows = await firstValueFrom(
        this.api.getLeaveTypes(this.includeArchived()),
      );

      if (!this.current(actor)) return;

      if (!Array.isArray(rows)
          || rows.some(row =>
            !row.id
            || typeof row.name !== 'string'
            || typeof row.isActive !== 'boolean'
            || typeof row.isPaid !== 'boolean'
            || !validRowVersion(row.rowVersion))) {
        throw new Error('Invalid leave type response');
      }

      this.rows.set(rows);
    } catch (error) {
      if (this.current(actor)) {
        this.error.set(this.failure(error));
      }
    } finally {
      if (!this.destroyed) this.loading.set(false);
    }
  }

  toggleArchived(value: boolean): void {
    if (this.busy()) return;

    this.includeArchived.set(value);
    this.closeEditor();
    void this.load();
  }

  openCreate(): void {
    if (!this.allowed() || this.busy()) return;

    this.selected.set(null);
    this.name = '';
    this.description = '';
    this.isPaid = true;
    this.reason = '';
    this.error.set('');
    this.notice.set('');
    this.result.set(null);
    this.mode.set('create');
  }

  openEdit(row: LeaveType): void {
    this.openExisting(row, 'edit');
  }

  openArchive(row: LeaveType): void {
    this.openExisting(row, 'archive');
  }

  private openExisting(
    row: LeaveType,
    mode: 'edit' | 'archive',
  ): void {
    if (!this.allowed()
        || this.busy()
        || !row.isActive
        || !validRowVersion(row.rowVersion)) return;

    this.selected.set(row);
    this.name = row.name;
    this.description = row.description ?? '';
    this.isPaid = row.isPaid;
    this.reason = '';
    this.error.set('');
    this.notice.set('');
    this.result.set(null);
    this.mode.set(mode);
  }

  closeEditor(): void {
    if (this.saving()) return;

    this.mode.set(null);
    this.selected.set(null);
    this.reason = '';
  }

  valid(): boolean {
    const mode = this.mode();

    if (!this.allowed()
        || !mode
        || !validLeaveTypeReason(this.reason)) return false;

    if (mode !== 'create') {
      const selected = this.selected();

      if (!selected?.isActive
          || !validRowVersion(selected.rowVersion)) return false;
    }

    return mode === 'archive'
      || (
        validLeaveTypeName(this.name)
        && validDescription(this.description)
      );
  }

  async save(): Promise<void> {
    const actor = this.actor();
    const mode = this.mode();
    const selected = this.selected();

    if (!actor || !mode || !this.valid() || this.busy()) return;

    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.result.set(null);

    try {
      const changeReason = this.reason.trim();
      const description = this.description.trim();

      let result: LeaveTypeChange;

      if (mode === 'create') {
        result = await firstValueFrom(
          this.api.createLeaveType({
            name: this.name.trim(),
            description: description || null,
            isPaid: this.isPaid,
            changeReason,
          }),
        );
      } else if (mode === 'edit' && selected) {
        result = await firstValueFrom(
          this.api.updateLeaveType(selected.id, {
            name: this.name.trim(),
            ...(description
              ? { description, clearDescription: false }
              : { clearDescription: true }),
            isPaid: this.isPaid,
            changeReason,
            rowVersion: selected.rowVersion,
          }),
        );
      } else if (mode === 'archive' && selected) {
        result = await firstValueFrom(
          this.api.archiveLeaveType(selected.id, {
            changeReason,
            rowVersion: selected.rowVersion,
          }),
        );
      } else {
        return;
      }

      if (!this.current(actor)) return;

      if (!result?.leaveType?.id
          || (selected && result.leaveType.id !== selected.id)
          || result.leaveType.isActive !== (mode !== 'archive')
          || !validRowVersion(result.leaveType.rowVersion)
          || !Array.isArray(result.warnings)
          || !Array.isArray(result.affectedPendingRequests)) {
        throw new Error('Invalid change response');
      }

      this.result.set(result);
      this.notice.set('Leave type change confirmed by the server.');
      this.mode.set(null);
      this.selected.set(null);
      this.reason = '';

      await this.load();
    } catch (error) {
      if (this.current(actor)) {
        this.error.set(this.failure(error));
        this.mode.set(null);
        this.selected.set(null);
        this.rows.set([]);
      }
    } finally {
      if (!this.destroyed) this.saving.set(false);
    }
  }
}
