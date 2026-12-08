import { Component, Injector, afterNextRender, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, combineLatest, distinctUntilChanged, map, of, startWith, switchMap, tap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeApiService } from '../employees/employee-api.service';
import { employeeDate, employeeGuid } from '../employees/employee-view';
import { OnboardingApiService } from './onboarding-api.service';
import { EmployeeOnboardingResponse } from './onboarding.models';
import { OnboardingProgress } from './onboarding-progress';
import { onboardingRead, ownOnboardingEmployee } from './onboarding-read';
import { OnboardingTasks } from './onboarding-tasks';

@Component({
  selector: 'app-employee-onboarding',
  imports: [RouterLink, OnboardingTasks, OnboardingProgress],
  templateUrl: './employee-onboarding.html',
  styleUrl: './onboarding.scss',
})
export class EmployeeOnboarding {
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  readonly completionMessage = signal('');
  private readonly api = inject(OnboardingApiService);
  private readonly employees = inject(EmployeeApiService);
  private readonly refresh = new Subject<void>();
  readonly profile = inject(AuthService).profile;
  readonly date = employeeDate;

  readonly view = toSignal(combineLatest([
    this.route.paramMap.pipe(map((params) => employeeGuid(params.get('employeeId'))), distinctUntilChanged()),
    toObservable(this.profile),
  ]).pipe(tap(() => this.completionMessage.set('')), switchMap(([id, user]) => this.refresh.pipe(
    startWith(undefined),
    switchMap(() => {
      if (!id) return of({ state: 'error' as const, message: 'Employee onboarding was not found.' });
      const checklist = this.api.getEmployee(id).pipe(map((result) =>
        result?.employeeId === id && result.tasks.every((task) => task.employeeId === id) ? result : null,
      ));
      if (user?.role === 'HRManager') return onboardingRead(checklist);
      if (user?.role === 'Employee') {
        return onboardingRead(ownOnboardingEmployee(this.employees, user.userId).pipe(
          switchMap((employee) => employee?.id === id ? checklist : of(null)),
        ));
      }
      return of({ state: 'error' as const, message: 'You do not have access to this onboarding information.' });
    }),
  ))), { initialValue: { state: 'loading' as const } });

  onCompleted(isReplay: boolean, status: HTMLElement, context: EmployeeOnboardingResponse): void {
    const current = this.view();
    if (current?.state !== 'ready' || current.data !== context) return;
    this.reload();
    this.completionMessage.set(isReplay ? 'The original completion was already recorded.' : 'Task completion recorded.');
    afterNextRender(() => status.focus(), { injector: this.injector });
  }

  reload(): void {
    this.completionMessage.set('');
    this.refresh.next();
  }
}
