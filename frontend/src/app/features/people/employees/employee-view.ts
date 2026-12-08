import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ParamMap } from '@angular/router';
import { EMPTY, Observable, catchError, expand, map, of, reduce, startWith } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api.config';
import { EmployeeDepartment, EmployeeDetailsResponse, EmployeeOperationResult, EmployeePage, EmployeeProjection } from './employee.models';

const maxInt32 = 2147483647;
const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'medium' });
const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' });

export function employeeGuid(value: string | null): string | undefined {
  return value && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value) &&
    value !== '00000000-0000-0000-0000-000000000000' ? value.toLowerCase() : undefined;
}

export function detailedEmployee(employee: EmployeeProjection): employee is EmployeeDetailsResponse {
  return 'userId' in employee;
}

export function employeeDirectoryQuery(params: ParamMap) {
  const active = params.get('isActive');
  const size = Number(params.get('pageSize'));
  const pageSize = Number.isInteger(size) && size >= 1 && size <= 100 ? size : 20;
  const rawPage = Number(params.get('page'));
  const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= maxInt32 &&
    (rawPage - 1) * pageSize <= maxInt32 ? rawPage : 1;
  return {
    search: params.get('search')?.trim().slice(0, 200) || undefined,
    departmentId: employeeGuid(params.get('departmentId')),
    isActive: active === 'true' ? true : active === 'false' ? false : undefined,
    page,
    pageSize,
  };
}

export function employeeDate(value: string): string {
  const timestamp = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(timestamp) ? date.format(timestamp) : 'Unavailable';
}

export function employeeTime(value: string): string {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? time.format(timestamp) : 'Unavailable';
}

export function employeeError(error: unknown): string {
  const code = error instanceof HttpErrorResponse ? error.status : error;
  switch (code) {
    case 0: return 'Unable to connect. Check your connection and try again.';
    case 400:
    case 'ValidationError': return 'The request is invalid. Check the link or filters.';
    case 401: return 'Your session has ended. Sign in to continue.';
    case 403:
    case 'Forbidden': return 'You do not have access to this employee information.';
    case 404:
    case 'NotFound': return 'Employee not found.';
    case 409:
    case 'Conflict': return 'Employee information changed. Reload before trying again.';
    default: return 'Employee information could not be loaded. Please try again.';
  }
}

type EmployeeView<T> = { state: 'loading' } | { state: 'ready'; data: T } | { state: 'error'; message: string };

export function employeeView<T>(request: Observable<EmployeeOperationResult<T>>): Observable<EmployeeView<T>> {
  return request.pipe(
    map((response): EmployeeView<T> => response?.success && response.data != null
      ? { state: 'ready', data: response.data }
      : { state: 'error', message: employeeError(response?.code) }),
    catchError((error: unknown) => of<EmployeeView<T>>({ state: 'error', message: employeeError(error) })),
    startWith<EmployeeView<T>>({ state: 'loading' }),
  );
}

export function employeeDepartments(http: HttpClient): Observable<readonly EmployeeDepartment[]> {
  const read = (page: number) => http.get<EmployeePage<EmployeeDepartment>>(`${API_BASE_URL}/departments`, {
    params: { page, pageSize: 100, includeArchived: true },
  });
  return read(1).pipe(
    expand((page) => page.page * page.pageSize < page.totalCount ? read(page.page + 1) : EMPTY),
    reduce((all, page) => all.concat(page.items), [] as EmployeeDepartment[]),
  );
}
