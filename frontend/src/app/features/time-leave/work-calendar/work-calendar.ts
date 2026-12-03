import {
  Component,
  computed,
  inject,
  signal,
  DestroyRef,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { CalendarApiService } from './calendar-api.service';
import { WEEKDAYS } from './calendar.models';

import {
  businessDateInColombo,
} from '../attendance/attendance.models';

import {
  validBusinessDate,
  validRowVersion,
} from '../attendance-corrections/attendance-correction.validation';

import type {
  WorkCalendar,
  CalendarVersion,
  CalendarImpact,
  CalendarImpactRequest,
  Holiday,
  Weekday,
} from './calendar.models';

type Mode = 'calendar' | 'create' | 'update' | 'delete';

@Component({
  selector: 'app-work-calendar',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './work-calendar.html',
  styleUrl: './work-calendar.scss',
})
export class WorkCalendarPage {
  private readonly auth = inject(AuthService);
  private readonly api = inject(CalendarApiService);
  private destroyed = false;

  readonly role = computed(() => {
    const p = this.auth.profile();
    return p?.isActive && p.emailConfirmed ? p.role : '';
  });

  readonly canRead = computed(() =>
    ['HRManager', 'Employee', 'CEO'].includes(this.role()),
  );

  readonly canEdit = computed(() =>
    this.role() === 'HRManager',
  );

  readonly canReadHolidays = computed(() =>
    ['HRManager', 'Employee'].includes(this.role()),
  );

  readonly loadedUser = signal('');

  readonly authorized = computed(() =>
    this.canRead()
    && !!this.loadedUser()
    && this.loadedUser() === this.auth.profile()?.userId,
  );

  readonly current = signal<WorkCalendar | null>(null);
  readonly versions = signal<CalendarVersion[]>([]);
  readonly holidays = signal<Holiday[]>([]);
  readonly latest = computed(() =>
    [...this.versions()].sort(
      (a, b) => b.versionNumber - a.versionNumber,
    )[0] ?? null,
  );

  readonly weekdays = WEEKDAYS;
  readonly days = signal<Weekday[]>([]);
  readonly start = signal('');
  readonly grace = signal<number>(0);
  readonly effective = signal('');
  readonly reason = signal('');
  readonly year = signal(Number(
    businessDateInColombo().slice(0, 4),
  ));

  readonly mode = signal<Mode>('calendar');
  readonly selectedHoliday = signal('');
  readonly holidayDate = signal('');
  readonly holidayName = signal('');

  readonly preview = signal<CalendarImpact | null>(null);
  readonly previewKey = signal('');
  readonly previewVersion = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly holidayError = signal('');

  readonly draftKey = computed(() => JSON.stringify({
    mode: this.mode(),
    days: this.days(),
    start: this.start(),
    grace: this.grace(),
    effective: this.effective(),
    reason: this.reason(),
    holidayId: this.selectedHoliday(),
    holidayDate: this.holidayDate(),
    holidayName: this.holidayName(),
    version: this.latest()?.rowVersion,
  }));

  readonly canSave = computed(() =>
    this.authorized()
    && this.canEdit()
    && !this.busy()
    && !!this.preview()
    && this.previewKey() === this.draftKey()
    && this.previewVersion() === this.latest()?.rowVersion,
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
    });
    void this.refresh();
  }

  private sameUser(userId: string): boolean {
    return !this.destroyed
      && !!userId
      && this.auth.profile()?.userId === userId
      && this.canRead();
  }

  private message(error: unknown): string {
    const e = error as {
      status?: number;
      error?: { message?: string };
      message?: string;
    };

    return e.error?.message
      ?? (e.status === 409
        ? 'Calendar changed. Reload and preview again.'
        : e.status === 0
          ? 'Backend unavailable.'
          : e.message ?? 'Unable to complete request.');
  }

  private clearPreview(): void {
    this.preview.set(null);
    this.previewKey.set('');
    this.previewVersion.set('');
  }

  async refresh(): Promise<void> {
    if (this.busy()) return;

    const userId = this.auth.profile()?.userId ?? '';

    this.loadedUser.set('');
    this.current.set(null);
    this.versions.set([]);
    this.holidays.set([]);
    this.clearPreview();
    this.error.set('');
    this.holidayError.set('');

    if (!this.sameUser(userId)) {
      this.error.set('Access denied.');
      return;
    }

    this.busy.set(true);

    try {
      const calendar = await firstValueFrom(
        this.api.getCalendar(),
      );

      if (!this.sameUser(userId)) return;

      if (!calendar.id || !Array.isArray(calendar.workingDays)) {
        throw new Error('Invalid calendar response.');
      }

      this.current.set(calendar);
      this.loadedUser.set(userId);

      if (this.canEdit()) {
        const versions = await firstValueFrom(
          this.api.getVersions(),
        );

        if (!this.sameUser(userId) || !this.canEdit()) return;

        if (!Array.isArray(versions)) {
          throw new Error('Invalid version history.');
        }

        this.versions.set(versions);

        const latest = this.latest();

        if (latest) {
          this.days.set([...latest.workingDays]);
          this.start.set(latest.standardStartTime);
          this.grace.set(latest.graceMinutes);
          this.effective.set('');
          this.reason.set('');
          this.mode.set('calendar');
          this.selectedHoliday.set('');
          this.holidayDate.set('');
          this.holidayName.set('');
        }
      }

      if (this.canReadHolidays()) {
        try {
          await this.fetchHolidays(userId);
        } catch (error) {
          if (this.sameUser(userId)) {
            this.holidayError.set(this.message(error));
          }
        }
      }
    } catch (error) {
      if (this.sameUser(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.busy.set(false);
    }
  }

  private async fetchHolidays(userId: string): Promise<void> {
    const year = this.year();

    if (!Number.isInteger(year) || year < 1 || year > 9999) {
      throw new Error('Enter a valid calendar year.');
    }

    const result = await firstValueFrom(
      this.api.getHolidays(year),
    );

    if (!this.sameUser(userId) || !this.canReadHolidays()) return;

    if (!Array.isArray(result)) {
      throw new Error('Invalid holiday response.');
    }

    this.holidays.set(result);
  }

  async loadHolidays(): Promise<void> {
    if (this.busy() || !this.authorized()
        || !this.canReadHolidays()) return;

    this.holidays.set([]);
    this.holidayError.set('');
    this.busy.set(true);

    try {
      await this.fetchHolidays(this.loadedUser());
    } catch (error) {
      this.holidayError.set(this.message(error));
    } finally {
      this.busy.set(false);
    }
  }

  toggleDay(index: number): void {
    if (!this.canEdit() || this.busy()) return;

    const day = index as Weekday;

    this.days.update(days => days.includes(day)
      ? days.filter(item => item !== day)
      : [...days, day].sort((a, b) => a - b));
  }

  dayLabel(days: Weekday[]): string {
    return days.map(day => WEEKDAYS[day]).join(', ');
  }

  selectMode(mode: Mode): void {
    this.mode.set(mode);
    this.selectedHoliday.set('');
    this.holidayDate.set('');
    this.holidayName.set('');
    this.clearPreview();
  }

  selectHoliday(id: string): void {
    this.selectedHoliday.set(id);

    const holiday = this.latest()?.holidays.find(
      item => item.holidayId === id,
    );

    this.holidayDate.set(holiday?.holidayDate ?? '');
    this.holidayName.set(holiday?.name ?? '');
  }

  private buildPreview(): CalendarImpactRequest {
    const latest = this.latest();
    const date = this.effective();
    const today = businessDateInColombo();

    if (!latest || !validRowVersion(latest.rowVersion)) {
      throw new Error('Reload the latest calendar version.');
    }

    if (!validBusinessDate(date)
        || date <= today
        || date < latest.effectiveFrom) {
      throw new Error(
        'Choose a future effective date not before the latest revision.',
      );
    }

    const reason = this.reason().trim();

    if (!reason || reason.length > 500) {
      throw new Error('A change reason is required (max 500 characters).');
    }

    if (this.mode() === 'calendar') {
      const days = this.days();
      const start = this.start();
      const grace = this.grace();

      if (!days.length
          || new Set(days).size !== days.length
          || days.some(day => day < 0 || day > 6)) {
        throw new Error('Select valid working days.');
      }

      if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(start)
          || !Number.isInteger(grace)
          || grace < 0 || grace > 1439) {
        throw new Error('Invalid attendance start time or grace period.');
      }

      return {
        effectiveFrom: date,
        workingDays: days,
        standardStartTime: start.length === 5 ? `${start}:00` : start,
        graceMinutes: grace,
      };
    }

    const operation = this.mode();
    const id = this.selectedHoliday();

    const original = latest.holidays.find(
      holiday => holiday.holidayId === id,
    );

    if (operation !== 'create') {
      if (!original || original.holidayDate <= today
          || original.holidayDate < date) {
        throw new Error('Select an eligible future holiday.');
      }
    }

    if (operation === 'delete') {
      return {
        effectiveFrom: date,
        holidayChanges: [{ operation, holidayId: id }],
      };
    }

    const holidayDate = this.holidayDate();
    const name = this.holidayName().trim();

    if (!validBusinessDate(holidayDate)
        || holidayDate <= today || holidayDate < date) {
      throw new Error('Holiday date must be future-effective.');
    }

    if (!name || name.length > 200) {
      throw new Error('A valid holiday name is required.');
    }

    return {
      effectiveFrom: date,
      holidayChanges: [{
        operation,
        ...(operation === 'update' ? { holidayId: id } : {}),
        holidayDate,
        name,
      }],
    };
  }

  async previewChanges(): Promise<void> {
    if (this.busy() || !this.authorized() || !this.canEdit()) return;

    this.clearPreview();
    this.error.set('');
    this.notice.set('');

    const userId = this.loadedUser();

    try {
      const request = this.buildPreview();
      const key = this.draftKey();
      const version = this.latest()!.rowVersion;

      this.busy.set(true);

      const impact = await firstValueFrom(
        this.api.previewImpact(request),
      );

      if (!this.sameUser(userId) || !this.canEdit()) return;

      if (impact.effectiveFrom !== request.effectiveFrom
          || !Array.isArray(impact.affectedPendingRequests)
          || !Array.isArray(impact.warnings)
          || !Number.isInteger(impact.affectedPendingRequestCount)
          || impact.affectedPendingRequestCount < 0) {
        throw new Error('Invalid impact preview response.');
      }

      const history = await firstValueFrom(
        this.api.getVersions(),
      );

      if (!this.sameUser(userId) || !this.canEdit()) return;

      const latest = [...history].sort(
        (a, b) => b.versionNumber - a.versionNumber,
      )[0];

      if (latest?.rowVersion !== version || key !== this.draftKey()) {
        throw new Error('Calendar changed. Reload and preview again.');
      }

      this.preview.set(impact);
      this.previewKey.set(key);
      this.previewVersion.set(version);
    } catch (error) {
      if (this.sameUser(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.busy.set(false);
    }
  }

  async save(): Promise<void> {
    if (!this.canSave()) return;

    const userId = this.loadedUser();

    this.error.set('');
    this.notice.set('');

    try {
      const proposed = this.buildPreview();
      const revision = {
        effectiveFrom: proposed.effectiveFrom,
        changeReason: this.reason().trim(),
        rowVersion: this.latest()!.rowVersion,
      };

      const mode = this.mode();
      const id = this.selectedHoliday();

      this.busy.set(true);
      this.clearPreview();

      const operation = mode === 'calendar'
        ? this.api.updateCalendar({
            ...revision,
            workingDays: proposed.workingDays!,
            standardStartTime: proposed.standardStartTime!,
            graceMinutes: proposed.graceMinutes!,
          })
        : mode === 'create'
          ? this.api.createHoliday({
              ...revision,
              holidayDate: this.holidayDate(),
              name: this.holidayName().trim(),
            })
          : mode === 'update'
            ? this.api.updateHoliday(id, {
                ...revision,
                holidayDate: this.holidayDate(),
                name: this.holidayName().trim(),
              })
            : this.api.deleteHoliday(id, revision);

      const result = await firstValueFrom(operation);

      if (!this.sameUser(userId) || !this.canEdit()) return;

      if (!result.calendar?.id
          || result.calendar.effectiveFrom !== revision.effectiveFrom
          || result.calendar.versionNumber <= this.latest()!.versionNumber) {
        throw new Error('Result not verified. Reload version history.');
      }

      this.busy.set(false);
      await this.refresh();

      if (this.sameUser(userId)) {
        this.notice.set(
          `Calendar version ${result.calendar.versionNumber} saved.`,
        );
      }
    } catch (error) {
      if (this.sameUser(userId)) {
        this.error.set(this.message(error));
      }
    } finally {
      this.busy.set(false);
    }
  }
}
