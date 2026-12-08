import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, distinctUntilChanged, map, of, startWith, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeApiService } from './employee-api.service';
import { EmployeeMutations } from './employee-mutations';
import { EmploymentHistory } from './employment-history';
import { detailedEmployee, employeeDate, employeeDirectoryQuery, employeeGuid, employeeTime, employeeView } from './employee-view';

@Component({
  selector: 'app-employee-details',
  imports: [RouterLink, EmploymentHistory, EmployeeMutations],
  templateUrl: './employee-details.html',
  styleUrl: './employee-screens.scss',
})
export class EmployeeDetails {
  private readonly api = inject(EmployeeApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly refresh = new Subject<void>();
  readonly profile = inject(AuthService).profile;
  readonly historyOpen = signal(false);
  readonly updated = signal(false);
  readonly timestamp = employeeTime;
  readonly date = employeeDate;
  readonly listQuery = toSignal(this.route.queryParamMap.pipe(map(employeeDirectoryQuery)), {
    initialValue: employeeDirectoryQuery(this.route.snapshot.queryParamMap),
  });

  private readonly response = toSignal(this.route.paramMap.pipe(
    map((params) => employeeGuid(params.get('employeeId'))), distinctUntilChanged(),
    tap(() => {
      this.historyOpen.set(false);
      this.updated.set(false);
    }),
    switchMap((id) => id ? this.refresh.pipe(
      startWith(undefined), switchMap(() => employeeView(this.api.getDetails(id))),
    ) : of({ state: 'error' as const, message: 'Employee not found.' })),
  ), { initialValue: { state: 'loading' } });

  readonly view = computed(() => {
    const response = this.response();
    if (response.state !== 'ready') return response;
    const profile = this.profile();
    if (profile?.role === 'HRManager' || profile?.role === 'CEO' ||
      (profile?.role === 'Employee' && detailedEmployee(response.data) && response.data.userId === profile.userId)) {
      return response;
    }
    return { state: 'error' as const, message: 'You do not have access to this employee information.' };
  });

  readonly detail = computed(() => {
    const view = this.view();
    const role = this.profile()?.role;
    return view.state === 'ready' && (role === 'HRManager' || role === 'Employee') &&
      detailedEmployee(view.data) ? view.data : null;
  });

  refreshAfterUpdate(employeeId: string): void {
    if (employeeId !== employeeGuid(this.route.snapshot.paramMap.get('employeeId'))) return;
    this.updated.set(true);
    this.reload();
  }

  reload(): void {
    this.refresh.next();
  }
}
