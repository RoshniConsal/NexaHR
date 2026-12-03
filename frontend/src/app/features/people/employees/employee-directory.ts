import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, catchError, distinctUntilChanged, map, of, startWith, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeApiService } from './employee-api.service';
import { EmployeeDepartment, EmployeeDirectoryResponse } from './employee.models';
import { detailedEmployee, employeeDepartments, employeeDirectoryQuery, employeeView } from './employee-view';

@Component({
  selector: 'app-employee-directory',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './employee-directory.html',
  styleUrl: './employee-screens.scss',
})
export class EmployeeDirectory {
  private readonly api = inject(EmployeeApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly refresh = new Subject<void>();
  private readonly refreshDepartments = new Subject<void>();

  readonly profile = inject(AuthService).profile;
  readonly form = inject(FormBuilder).nonNullable.group({ search: '', departmentId: '', active: '', pageSize: 20 });
  private readonly query = this.route.queryParamMap.pipe(map(employeeDirectoryQuery));
  readonly scope = toSignal(this.query, { initialValue: employeeDirectoryQuery(this.route.snapshot.queryParamMap) });
  readonly departments = toSignal(toObservable(this.profile).pipe(
    map((profile) => profile?.role), distinctUntilChanged(),
    switchMap((role) => role === 'HRManager' ? this.refreshDepartments.pipe(
      startWith(undefined),
      switchMap(() => employeeDepartments(this.http).pipe(
        map((items) => ({ items, failed: false, loading: false })),
        catchError(() => of({ items: [], failed: true, loading: false })),
        startWith({ items: [], failed: false, loading: true }),
      )),
    ) : of({ items: [], failed: false, loading: false })),
  ), { initialValue: { items: [] as readonly EmployeeDepartment[], failed: false, loading: false } });

  readonly view = toSignal(this.query.pipe(
    tap(({ search, departmentId, isActive, pageSize }) => this.form.setValue({
      search: search ?? '', departmentId: departmentId ?? '', active: isActive === undefined ? '' : String(isActive), pageSize,
    })),
    switchMap((query) => this.refresh.pipe(
      startWith(undefined),
      switchMap(() => employeeView(this.api.list(query))),
    )),
  ), { initialValue: { state: 'loading' } });

  applyFilters(): void {
    const { search, departmentId, active, pageSize } = this.form.getRawValue();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { search: search.trim() || null, departmentId: departmentId || null, isActive: active || null, pageSize },
    });
  }

  clearFilters(): void {
    this.form.reset();
    void this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  reload(): void {
    this.refresh.next();
  }

  retryDepartments(): void {
    this.refreshDepartments.next();
  }

  goToPage(page: number): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { page }, queryParamsHandling: 'merge' });
  }

  visible(result: EmployeeDirectoryResponse) {
    const profile = this.profile();
    if (profile?.role === 'Employee') {
      return result.items.filter((item) => detailedEmployee(item) && item.userId === profile.userId);
    }
    return profile?.role === 'CEO' || profile?.role === 'HRManager' ? result.items : [];
  }
}
