import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Subject, catchError, map, of, startWith, switchMap } from 'rxjs';
import { EmployeeApiService } from './employee-api.service';
import { EmployeeDetailsResponse } from './employee.models';
import { employeeDate, employeeDepartments, employeeTime, employeeView } from './employee-view';

interface HistoryValue {
  label: string;
  value: string;
}

@Component({
  selector: 'app-employment-history',
  templateUrl: './employment-history.html',
  styleUrl: './employee-screens.scss',
})
export class EmploymentHistory {
  private readonly api = inject(EmployeeApiService);
  private readonly http = inject(HttpClient);
  private readonly requests = new Subject<number>();
  readonly employee = input.required<EmployeeDetailsResponse>();
  readonly hr = input(false);
  readonly page = signal(1);
  readonly timestamp = employeeTime;
  private readonly departments = toSignal(toObservable(this.hr).pipe(
    switchMap((hr) => hr ? employeeDepartments(this.http).pipe(catchError(() => of([]))) : of([])),
  ), { initialValue: [] });
  private readonly departmentNames = computed(() => {
    const employee = this.employee();
    return new Map([
      [employee.departmentId, employee.department],
      ...this.departments().map((department): [string, string] => [department.departmentId, department.name]),
    ]);
  });

  readonly view = toSignal(toObservable(this.employee).pipe(
    map((employee) => employee.id),
    switchMap((id) => this.requests.pipe(
      startWith(1),
      switchMap((page) => employeeView(this.api.getEmploymentHistory(id, { page, pageSize: 20 }))),
    )),
  ), { initialValue: { state: 'loading' } });

  goToPage(page: number): void {
    this.page.set(page);
    this.requests.next(page);
  }

  title(changeType: string): string {
    switch (changeType) {
      case 'EmployeeUpdated': return 'Employment details updated';
      case 'EmployeeActivated': return 'Employee activated';
      case 'WorkEmailVerified': return 'Work email verified';
      default: return 'Employment change';
    }
  }

  values(json: string | null): HistoryValue[] {
    if (!json) return [];
    let values: unknown;
    try {
      values = JSON.parse(json);
    } catch {
      return [];
    }
    if (!values || typeof values !== 'object') return [];
    const result: HistoryValue[] = [];
    if ('DepartmentId' in values && typeof values.DepartmentId === 'string') {
      result.push({ label: 'Department', value: this.departmentNames().get(values.DepartmentId) ?? 'Name unavailable' });
    }
    if ('Designation' in values && typeof values.Designation === 'string') {
      result.push({ label: 'Designation', value: values.Designation });
    }
    if ('EmploymentType' in values && typeof values.EmploymentType === 'string') {
      result.push({ label: 'Employment type', value: values.EmploymentType });
    }
    if ('JoiningDate' in values && typeof values.JoiningDate === 'string') {
      result.push({ label: 'Joining date', value: employeeDate(values.JoiningDate) });
    }
    return result;
  }
}
