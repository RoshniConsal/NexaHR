import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { BehaviorSubject, EMPTY, Observable, catchError, combineLatest, distinctUntilChanged, expand, filter, from, map, merge, of, reduce, skip, startWith, switchMap, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { API_BASE_URL } from '../../core/config/api.config';
import { employeeDepartments } from '../people/employees/employee-view';
import { UserProfile } from '../../core/auth/auth.models';
import { csvFilename, exportError, initiateCsvDownload, verifyCsv } from './report-download';
import { ReportApiService } from './report-api.service';
import {
  ReportPagination, ReportRequest, ReportResponse, ReportType,
  attendanceDayStatuses, attendanceSessionStatuses, hiringStages, leaveStatuses,
} from './report.models';
import { businessToday, businessZone, displayCell, reportError, reportProjection, validBusinessDate } from './report-view';

type Selection = ReportRequest & ReportPagination;
interface ExportContext {
  user: UserProfile;
  selection: Selection;
  report: ReportResponse;
}
type ExportStatus = { context: ExportContext; state: 'busy' | 'done' } |
  { context: ExportContext; state: 'error'; message: string };
type Read<T> = { state: 'ready'; data: T } | { state: 'loading' } | { state: 'error'; message: string };

interface VacancyOption { vacancyId: string; title: string; departmentName: string; }
interface VacancyPage { items: readonly VacancyOption[]; page: number; pageSize: number; totalCount: number; }

const defaults = { fromDate: '', toDate: '', departmentId: '', vacancyId: '', stage: '', status: '' };
const firstPage = { page: 1, pageSize: 20 };
const reportTypes: readonly { key: ReportType; title: string; description: string }[] = [
  { key: 'hiring', title: 'Hiring', description: 'Applications, current hiring stages and vacancy capacity.' },
  { key: 'workforce', title: 'Workforce', description: 'A current snapshot of active employees and accounts.' },
  { key: 'attendance', title: 'Attendance', description: 'Attendance sessions and current business-day status.' },
  { key: 'leave', title: 'Leave', description: 'Leave requests and usage for requests overlapping the selected dates.' },
];

function read<T>(source: Observable<T>): Observable<Read<T>> {
  return source.pipe(
    map((data): Read<T> => ({ state: 'ready', data })),
    catchError((error: unknown) => of<Read<T>>({ state: 'error', message: reportError(error) })),
    startWith<Read<T>>({ state: 'loading' }),
  );
}

function option<T extends string>(choices: readonly T[], value: string): T | undefined {
  return choices.find((choice) => choice === value);
}

@Component({
  selector: 'app-reports',
  imports: [ReactiveFormsModule],
  templateUrl: './reports.html',
  styleUrl: './reports.scss',
})
export class Reports {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly exportStatus = signal<ExportStatus | null>(null);
  private readonly profile = inject(AuthService).profile;
  private readonly api = inject(ReportApiService);
  private readonly http = inject(HttpClient);
  private readonly applied = new BehaviorSubject<Selection>({ type: 'hiring', filters: {}, ...firstPage });
  private readonly refreshLookups = new BehaviorSubject(0);

  readonly selections = reportTypes;
  readonly form = inject(FormBuilder).nonNullable.group(defaults);
  readonly hr = computed(() => this.profile()?.role === 'HRManager');
  readonly validation = signal('');
  readonly stages = hiringStages;
  readonly businessZone = businessZone;
  readonly cell = displayCell;
  readonly appliedSelection = toSignal(this.applied, { requireSync: true });
  readonly selected = computed(() => this.appliedSelection().type);
  readonly reportInfo = computed(() => reportTypes.find((entry) => entry.key === this.selected()));
  private readonly actor = toObservable(this.profile);

  private previousActor: string | undefined;
  private readonly response = toSignal(this.actor.pipe(
    switchMap((user) => {
      const actor = user ? user.userId + ':' + user.role : undefined;
      if (actor !== this.previousActor) {
        if (this.previousActor !== undefined) {
          this.form.reset(defaults);
          this.validation.set('');
          this.applied.next({ type: this.selected(), filters: {}, ...firstPage });
        }
        this.previousActor = actor;
      }
      if (!user?.isActive || !user.emailConfirmed || (user.role !== 'HRManager' && user.role !== 'CEO')) return of(undefined);
      return this.applied.pipe(switchMap((selection) => read(this.api.getReport(selection, { page: selection.page, pageSize: selection.pageSize }).pipe(map((response) => {
        const projected = reportProjection(response, selection.type, user.role === 'CEO');
        if (!projected) throw new Error('Invalid report projection');
        return projected;
      }))).pipe(map((result) => ({ user, selection, result })))));
    }),
  ));

  readonly view = computed(() => {
    const response = this.response();
    return response && response.user === this.profile() && response.selection === this.appliedSelection()
      ? response.result : undefined;
  });

  private readonly exportContext = computed<ExportContext | null>(() => {
    const result = this.view();
    const user = this.profile();
    const selection = this.appliedSelection();
    if (result?.state !== 'ready' || !user?.isActive || !user.emailConfirmed ||
        (user.role !== 'CEO' && user.role !== 'HRManager')) return null;
    const report = result.data;
    if (report.projection !== (user.role === 'CEO' ? 'aggregate' : 'detailed')) return null;
    const requested = new Map(Object.entries(selection.filters));
    for (const key of ['fromDate', 'toDate', 'departmentId', 'vacancyId', 'stage', 'status'] as const) {
      if ((requested.get(key) ?? null) !== report.filters[key]) return null;
    }
    return { user, selection, report };
  });

  readonly canExport = computed(() => this.exportContext() !== null);
  readonly exportFeedback = computed(() => {
    const status = this.exportStatus();
    return status?.context === this.exportContext() ? status : null;
  });

  downloadCsv(): void {
    const context = this.exportContext();
    if (!context || this.exportFeedback()?.state === 'busy') return;
    this.exportStatus.set({ context, state: 'busy' });
    const { type } = context.selection;

    this.api.exportReport(context.selection).pipe(
      switchMap((response) => from(verifyCsv(response, type, context.report.projection)).pipe(
        map((blob) => ({ blob, filename: csvFilename(response.headers.get('Content-Disposition'), type) })),
      )),
      takeUntil(merge(this.applied.pipe(skip(1)), this.actor.pipe(filter((user) => user !== context.user)))),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ blob, filename }) => {
        if (this.exportContext() !== context || this.destroyRef.destroyed) return;
        try {
          initiateCsvDownload(this.document, blob, filename);
          this.exportStatus.set({ context, state: 'done' });
        } catch (error) {
          void this.showExportError(context, error);
        }
      },
      error: (error: unknown) => { void this.showExportError(context, error); },
    });
  }

  private async showExportError(context: ExportContext, error: unknown): Promise<void> {
    const message = await exportError(error);
    if (!this.destroyRef.destroyed && this.exportContext() === context) {
      this.exportStatus.set({ context, state: 'error', message });
    }
  }

  readonly workforceShare = computed(() => {
    const result = this.view();
    if (this.selected() !== 'workforce' || result?.state !== 'ready') return null;
    const metric = (key: string) => result.data.metrics.find((item) => item.key === key && item.status === 'available')?.value;
    const employees = metric('activeEmployees');
    const hr = metric('activeHr');
    const total = metric('activeHeadcount');
    return employees != null && hr != null && total != null && employees >= 0 && hr >= 0 && total > 0 &&
      employees + hr === total ? { employees, total } : null;
  });

  readonly departments = toSignal(combineLatest([this.actor, this.refreshLookups]).pipe(
    switchMap(([user]) => user?.isActive && user.emailConfirmed && user.role === 'HRManager'
      ? read(employeeDepartments(this.http)) : of(undefined)),
  ));

  readonly vacancies = toSignal(combineLatest([
    this.actor,
    this.applied.pipe(map((selection) => selection.type), distinctUntilChanged()),
    this.refreshLookups,
  ]).pipe(switchMap(([user, type]) => type === 'hiring' && user?.isActive && user.emailConfirmed && (user.role === 'CEO' || user.role === 'HRManager')
    ? read(this.readVacancies()) : of(undefined))));

  select(type: ReportType): void {
    if (type === this.selected()) return;
    this.form.reset(defaults);
    this.validation.set('');
    this.applied.next({ type, filters: {}, ...firstPage });
  }

  apply(): void {
    const fields = this.form.getRawValue();
    const type = this.selected();
    const { fromDate, toDate } = fields;
    if (type !== 'workforce' && ((fromDate && !validBusinessDate(fromDate)) ||
      (toDate && !validBusinessDate(toDate)) || (fromDate && toDate && fromDate > toDate))) {
      this.validation.set('Enter valid dates and keep the start date on or before the end date.');
      return;
    }

    const today = businessToday();
    if (type === 'attendance' && option(attendanceDayStatuses, fields.status) &&
        (fromDate !== today || toDate !== today)) {
      this.validation.set('This status requires both dates to be today in Asia/Colombo.');
      return;
    }

    const departmentId = this.hr() ? fields.departmentId || undefined : undefined;
    const scope = firstPage;
    const range = { fromDate: fromDate || undefined, toDate: toDate || undefined };
    this.validation.set('');
    switch (type) {
      case 'hiring':
        this.applied.next({ type, ...scope, filters: { ...range, departmentId,
          vacancyId: fields.vacancyId || undefined, stage: option(hiringStages, fields.stage) } });
        break;
      case 'workforce':
        this.applied.next({ type, ...scope, filters: { departmentId, status: option(['Active'] as const, fields.status) } });
        break;
      case 'attendance':
        this.applied.next({ type, ...scope, filters: { ...range, departmentId,
          status: option([...attendanceSessionStatuses, ...attendanceDayStatuses], fields.status) } });
        break;
      case 'leave':
        this.applied.next({ type, ...scope, filters: { ...range, departmentId, status: option(leaveStatuses, fields.status) } });
        break;
    }
  }

  reset(): void {
    this.form.reset(defaults);
    this.validation.set('');
    this.applied.next({ type: this.selected(), filters: {}, ...firstPage });
  }

  retry(): void {
    this.applied.next({ ...this.appliedSelection() });
  }

  goToPage(page: number, report: ReportResponse): void {
    const current = this.view();
    if (current?.state !== 'ready' || current.data !== report || page < 1 || page > Math.ceil(report.totalCount / report.pageSize) ||
        (page - 1) * report.pageSize > 2147483647) return;
    this.applied.next({ ...this.appliedSelection(), page });
  }

  setToday(): void {
    const today = businessToday();
    this.form.patchValue({ fromDate: today, toDate: today });
  }

  statuses(type: ReportType): readonly string[] {
    switch (type) {
      case 'workforce': return ['Active'];
      case 'attendance': return [...attendanceSessionStatuses, ...attendanceDayStatuses];
      case 'leave': return leaveStatuses;
      default: return [];
    }
  }

  optionLabel(value: string): string {
    return value.replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  departmentName(id: string): string {
    const lookup = this.departments();
    return (lookup?.state === 'ready' ? lookup.data.find((item) => item.departmentId === id)?.name : undefined)
      ?? 'Selected department';
  }

  vacancyName(id: string): string {
    const lookup = this.vacancies();
    return (lookup?.state === 'ready' ? lookup.data.find((item) => item.vacancyId === id)?.title : undefined)
      ?? 'Selected vacancy';
  }

  retryLookups(): void {
    this.refreshLookups.next(this.refreshLookups.value + 1);
  }

  private readVacancies(): Observable<readonly VacancyOption[]> {
    const get = (page: number) => this.http.get<VacancyPage>(API_BASE_URL + '/vacancies', { params: { page, pageSize: 100 } });
    return get(1).pipe(
      expand((result) => result.page < 100000 && result.page * result.pageSize < result.totalCount
        ? get(result.page + 1) : EMPTY),
      reduce((all, result) => all.concat(result.items), [] as VacancyOption[]),
    );
  }
}
