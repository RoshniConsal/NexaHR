import { Component, computed, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, combineLatest, distinctUntilChanged, map, of, startWith, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { employeeTime } from '../employees/employee-view';
import { PolicyApiService } from './policy-api.service';
import { acknowledgement, policyQuery, policyRead } from './policy-read';

@Component({
  selector: 'app-policy-list',
  imports: [RouterLink, ReactiveFormsModule],
  templateUrl: './policy-list.html',
  styleUrl: './policies.scss',
})
export class PolicyList {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(PolicyApiService);
  private readonly profile = inject(AuthService).profile;
  private readonly refresh = new Subject<void>();
  readonly hr = computed(() => this.profile()?.role === 'HRManager');
  readonly search = new FormControl('', { nonNullable: true });
  readonly time = employeeTime;
  readonly acknowledgement = acknowledgement;
  private readonly queryChanges = this.route.queryParamMap.pipe(
    map(policyQuery),
    distinctUntilChanged((a, b) => a.search === b.search && a.page === b.page && a.pageSize === b.pageSize),
    tap((query) => this.search.setValue(query.search ?? '')),
  );
  readonly query = toSignal(this.queryChanges, { initialValue: policyQuery(this.route.snapshot.queryParamMap) });
  private readonly response = toSignal(combineLatest([this.queryChanges, toObservable(this.profile)]).pipe(
    switchMap(([query, user]) => {
      if (user?.role !== 'HRManager' && user?.role !== 'CEO' && user?.role !== 'Employee') return of(undefined);
      return this.refresh.pipe(startWith(undefined), switchMap(() => policyRead(this.api.list(query))),
        map((view) => ({ view, user })));
    }),
  ));

  readonly view = computed(() => {
    const response = this.response();
    return response?.user === this.profile() ? response?.view : undefined;
  });

  apply(): void {
    this.navigate(1, this.search.value.trim().slice(0, 200) || undefined);
  }

  clear(): void {
    this.search.setValue('');
    this.navigate(1, undefined);
  }

  goTo(page: number): void {
    this.navigate(page, this.query().search);
  }

  reload(): void {
    this.refresh.next();
  }

  private navigate(page: number, search: string | undefined): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { search, page, pageSize: this.query().pageSize } });
  }
}
