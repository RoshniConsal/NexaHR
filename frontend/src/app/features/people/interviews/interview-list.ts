import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, ParamMap, Router, RouterLink } from '@angular/router';
import { Subject, map, startWith, switchMap, tap } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { InterviewApiService } from './interview-api.service';
import { InterviewListResponse, InterviewStatus } from './interview.models';
import { colomboDate, colomboTime, guid, interviewView } from './interview-view';

const statuses: readonly InterviewStatus[] = ['Scheduled', 'Completed', 'Cancelled'];
const defaultPageSize = 20;
const maxInt32 = 2147483647;

// Current Sri Lanka civil time is UTC+05:30. Reject invalid calendar inputs before serialization.
function localToUtc(value: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return undefined;
  const wallTime = new Date(value + ':00Z');
  if (!Number.isFinite(wallTime.valueOf()) || wallTime.toISOString().slice(0, 16) !== value) {
    return undefined;
  }
  return new Date(value + ':00+05:30').toISOString();
}

function filters(params: ParamMap) {
  const from = params.get('fromLocal') ?? '';
  const to = params.get('toLocal') ?? '';
  const fromUtc = localToUtc(from);
  const toUtc = localToUtc(to);
  const validRange = !(fromUtc && toUtc && fromUtc >= toUtc);
  const requestedSize = Number(params.get('pageSize'));
  const pageSize = Number.isInteger(requestedSize) && requestedSize >= 1 && requestedSize <= 100
    ? requestedSize : defaultPageSize;
  const page = Number(params.get('page'));
  return {
    applicationId: guid(params.get('applicationId')),
    vacancyId: guid(params.get('vacancyId')),
    status: statuses.find((status) => status === params.get('status')),
    fromUtc: validRange ? fromUtc : undefined,
    toUtc: validRange ? toUtc : undefined,
    fromLocal: validRange && fromUtc ? from : '',
    toLocal: validRange && toUtc ? to : '',
    page: Number.isInteger(page) && page >= 1 && page <= maxInt32 &&
      (page - 1) * pageSize <= maxInt32 ? page : 1,
    pageSize,
  };
}

@Component({
  selector: 'app-interview-list',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './interview-list.html',
  styleUrl: './interview-screens.scss',
})
export class InterviewList {
  private readonly api = inject(InterviewApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly refresh = new Subject<void>();

  readonly profile = inject(AuthService).profile;
  readonly scheduled = this.router.currentNavigation()?.extras.state?.['interviewScheduled'] === true;
  readonly statuses = statuses;
  readonly date = colomboDate;
  readonly time = colomboTime;
  readonly filterError = signal('');
  readonly form = inject(FormBuilder).nonNullable.group({
    status: '',
    fromLocal: '',
    toLocal: '',
    pageSize: defaultPageSize,
  });

  private readonly query = this.route.queryParamMap.pipe(map(filters));
  readonly scope = toSignal(this.query, { initialValue: filters(this.route.snapshot.queryParamMap) });
  readonly view = toSignal(this.query.pipe(
    tap(({ status, fromLocal, toLocal, pageSize }) => {
      this.form.setValue({ status: status ?? '', fromLocal, toLocal, pageSize });
      this.filterError.set('');
    }),
    switchMap(({ applicationId, vacancyId, status, fromUtc, toUtc, page, pageSize }) =>
      this.refresh.pipe(
        startWith(undefined),
        switchMap(() => interviewView(this.api.list({
          applicationId, vacancyId, status, fromUtc, toUtc, page, pageSize,
        }))),
      ),
    ),
  ), { initialValue: { state: 'loading' } });

  applyFilters(): void {
    const { status, fromLocal, toLocal, pageSize } = this.form.getRawValue();
    const from = localToUtc(fromLocal);
    const to = localToUtc(toLocal);
    if ((fromLocal && !from) || (toLocal && !to) || (from && to && from >= to)) {
      this.filterError.set('Enter valid dates and times. The end must be after the start.');
      return;
    }
    this.filterError.set('');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        applicationId: this.scope().applicationId,
        vacancyId: this.scope().vacancyId,
        status: status || null,
        fromLocal: fromLocal || null,
        toLocal: toLocal || null,
        pageSize,
      },
    });
  }

  clearFilters(): void {
    this.filterError.set('');
    this.form.reset();
    void this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  reload(): void {
    this.refresh.next();
  }

  goToPage(page: number): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { page },
      queryParamsHandling: 'merge',
    });
  }

  pageCount(result: InterviewListResponse): number {
    return Math.max(1, Math.ceil(result.totalCount / result.pageSize));
  }
}
