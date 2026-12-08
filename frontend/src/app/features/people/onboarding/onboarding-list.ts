import { HttpClient } from '@angular/common/http';
import { Component, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BehaviorSubject, Subject, catchError, distinctUntilChanged, from, map, mergeMap, of, scan, startWith, switchMap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeApiService } from '../employees/employee-api.service';
import { employeeDepartments } from '../employees/employee-view';
import { OnboardingApiService } from './onboarding-api.service';
import { OnboardingPage, OnboardingOwner, OnboardingQuery, OnboardingStatus } from './onboarding.models';
import { OnboardingProgress } from './onboarding-progress';
import { onboardingRead, ownOnboardingEmployee } from './onboarding-read';
import { OnboardingTasks } from './onboarding-tasks';

@Component({
  selector: 'app-onboarding-list',
  imports: [ReactiveFormsModule, RouterLink, OnboardingProgress, OnboardingTasks],
  templateUrl: './onboarding-list.html',
  styleUrl: './onboarding.scss',
})
export class OnboardingList {
  private readonly injector = inject(Injector);
  readonly completionMessage = signal('');
  private readonly api = inject(OnboardingApiService);
  private readonly employees = inject(EmployeeApiService);
  private readonly http = inject(HttpClient);
  private readonly profile = inject(AuthService).profile;
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly queries = new BehaviorSubject<OnboardingQuery>({ page: 1, pageSize: 20 });
  private readonly lookup = new BehaviorSubject('');
  private readonly refresh = new Subject<void>();

  readonly role = computed(() => this.profile()?.role);
  readonly filters = this.formBuilder.group({
    employeeId: '', departmentId: '', status: this.formBuilder.control<OnboardingStatus | ''>(''),
    ownerRole: this.formBuilder.control<OnboardingOwner | ''>(''), pageSize: 20,
  });
  readonly employeeSearch = this.formBuilder.control('');
  private readonly roleChanges = toObservable(this.role).pipe(distinctUntilChanged());

  readonly self = toSignal(toObservable(this.profile).pipe(
    map((user) => user?.role === 'Employee' ? user.userId : undefined),
    distinctUntilChanged(),
    switchMap((userId) => userId ? this.refresh.pipe(
      startWith(undefined),
      switchMap(() => onboardingRead(ownOnboardingEmployee(this.employees, userId))),
    ) : of(undefined)),
  ));

  readonly departments = toSignal(this.roleChanges.pipe(
    switchMap((role) => role === 'HRManager' ? this.refresh.pipe(
      startWith(undefined), switchMap(() => onboardingRead(employeeDepartments(this.http))),
    ) : of(undefined)),
  ));

  readonly employeeOptions = toSignal(this.roleChanges.pipe(
    switchMap((role) => role === 'HRManager' ? this.lookup.pipe(
      switchMap((search) => onboardingRead(this.employees.list({ search, pageSize: 20 }).pipe(map((response) => {
        if (!response.success || !response.data) throw new Error('Employee lookup failed');
        return response.data;
      })))),
    ) : of(undefined)),
  ));

  readonly applied = toSignal(this.queries, { requireSync: true });
  readonly view = toSignal(toObservable(this.profile).pipe(
    map((user) => user ? { role: user.role, id: user.userId } : undefined),
    distinctUntilChanged((left, right) => left?.id === right?.id && left?.role === right?.role),
    map((user) => {
      this.completionMessage.set('');
      return user?.role;
    }),
    switchMap((role) => role === 'HRManager' || role === 'Employee' ? this.queries.pipe(
      switchMap((query) => onboardingRead(this.api.list(role === 'HRManager' ? query : {
        ...query, employeeId: undefined, departmentId: undefined,
      }))),
    ) : of(undefined)),
  ));

  readonly names = toSignal(toObservable(this.view).pipe(
    switchMap((view) => {
      const empty = new Map<string, string>();
      if (this.role() !== 'HRManager' || view?.state !== 'ready') return of(empty);
      return from(new Set(view.data.items.map((task) => task.employeeId))).pipe(
        mergeMap((id) => this.employees.getDetails(id).pipe(
          map((result) => ({ id, name: result.success && result.data?.id === id ? result.data.fullName : null })),
          catchError(() => of({ id, name: null })),
        ), 5),
        scan((names, { id, name }) => name ? new Map(names).set(id, name) : names, empty),
        startWith(empty),
      );
    }),
  ), { initialValue: new Map<string, string>() });

  searchEmployees(): void {
    this.filters.controls.employeeId.setValue('');
    this.lookup.next(this.employeeSearch.value.trim());
  }

  apply(): void {
    this.completionMessage.set('');
    const filters = this.filters.getRawValue();
    this.queries.next({
      employeeId: filters.employeeId || undefined, departmentId: filters.departmentId || undefined,
      status: filters.status || undefined, ownerRole: filters.ownerRole || undefined,
      page: 1, pageSize: filters.pageSize,
    });
  }

  reset(): void {
    this.filters.reset();
    this.employeeSearch.reset();
    this.lookup.next('');
    this.apply();
  }

  goToPage(page: number): void {
    this.completionMessage.set('');
    this.queries.next({ ...this.applied(), page });
  }

  onCompleted(isReplay: boolean, status: HTMLElement, context: OnboardingPage): void {
    const current = this.view();
    if (current?.state !== 'ready' || current.data !== context) return;
    this.goToPage(this.applied().page ?? 1);
    this.completionMessage.set(isReplay ? 'The original completion was already recorded.' : 'Task completion recorded.');
    afterNextRender(() => status.focus(), { injector: this.injector });
  }

  reload(): void {
    this.refresh.next();
    if (this.employeeOptions()?.state === 'error') this.searchEmployees();
    this.goToPage(this.applied().page ?? 1);
  }
}
