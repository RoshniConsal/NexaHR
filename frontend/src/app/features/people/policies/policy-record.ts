import { Component, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, viewChild } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { Subject, combineLatest, filter, map, of, startWith, switchMap } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { employeeGuid, employeeTime } from '../employees/employee-view';
import { OnboardingPolicyOrigin } from '../onboarding/onboarding-policy-origin';
import { PolicyAcknowledgement } from './policy-acknowledgement';
import { PolicyApiService } from './policy-api.service';
import { PolicyDetails, PolicyVersion } from './policy.models';
import { PolicyRead, acknowledgement, policyQuery, policyRead, positiveInt } from './policy-read';

type PolicyRecordData = { kind: 'details'; record: PolicyDetails } | { kind: 'version'; record: PolicyVersion };

@Component({
  selector: 'app-policy-record',
  imports: [RouterLink, PolicyAcknowledgement],
  templateUrl: './policy-record.html',
  styleUrl: './policies.scss',
})
export class PolicyRecord {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly status = viewChild<ElementRef<HTMLElement>>('acknowledgementStatus');
  private readonly submissionRecorded = signal(false);
  private readonly api = inject(PolicyApiService);
  private readonly profile = inject(AuthService).profile;
  private readonly refresh = new Subject<void>();
  readonly hr = computed(() => this.profile()?.role === 'HRManager');
  readonly time = employeeTime;
  readonly acknowledgement = acknowledgement;
  private readonly originInfo = toSignal(this.router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
    map(() => this.router.currentNavigation()?.extras.info),
  ), { initialValue: this.router.currentNavigation()?.extras.info });
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  readonly origin = computed(() => {
    const info = this.originInfo();
    const user = this.profile();
    const params = this.params();
    return info instanceof OnboardingPolicyOrigin && user?.role === 'Employee' && user.isActive &&
      user.emailConfirmed && info.actorId === user.userId &&
      params.get('policyId')?.toLowerCase() === info.policyId && positiveInt(params.get('version')) === info.version &&
      info.employeeId.length === 36 && employeeGuid(info.employeeId) &&
      info.taskId.length === 36 && employeeGuid(info.taskId) ? info : null;
  });
  readonly exact = this.route.snapshot.data['exactVersion'] === true;
  readonly listQuery = toSignal(this.route.queryParamMap.pipe(map(policyQuery)), {
    initialValue: policyQuery(this.route.snapshot.queryParamMap),
  });

  private readonly response = toSignal(combineLatest([this.route.paramMap, toObservable(this.profile)]).pipe(
    switchMap(([params, user]) => {
      this.submissionRecorded.set(false);
      const rawId = params.get('policyId');
      const id = rawId?.length === 36 ? employeeGuid(rawId) : undefined;
      const version = positiveInt(params.get('version'));
      if (!id || (this.exact && version === null)) {
        return of({ user, view: { state: 'error' as const, message: 'This policy link is invalid.' } });
      }
      if (user?.role !== 'HRManager' && user?.role !== 'CEO' && user?.role !== 'Employee') {
        return of({ user, view: { state: 'error' as const, message: 'You do not have access to this policy information.' } });
      }
      return this.refresh.pipe(startWith(undefined), switchMap(() => {
        if (this.exact && version !== null) {
          return policyRead(this.api.openVersion(id, version).pipe(map((result) => ({
            ...result,
            data: result.data?.policyId === id && result.data.version === version
              ? { kind: 'version' as const, record: result.data } : null,
          }))));
        }

        return policyRead(this.api.details(id).pipe(map((result) => ({
          ...result,
          data: result.data?.id === id && (user.role === 'HRManager' || result.data.currentVersion !== null)
            ? { kind: 'details' as const, record: result.data } : null,
        }))));
      }), map((view) => ({ view, user })));
    }),
  ));

  readonly view = computed<PolicyRead<PolicyRecordData>>(() => {
    const response = this.response();
    return response?.user === this.profile() ? response.view : { state: 'loading' };
  });

  readonly replay = computed(() => !!this.origin() && !this.submissionRecorded());

  readonly canSubmit = (version: PolicyVersion): boolean => {
    const user = this.profile();
    const view = this.view();
    const params = this.route.snapshot.paramMap;
    return this.exact && !this.submissionRecorded() && !!user?.isActive && user.emailConfirmed &&
      (user.role === 'HRManager' || user.role === 'Employee') &&
      view.state === 'ready' && view.data.kind === 'version' && view.data.record === version &&
      params.get('policyId')?.toLowerCase() === version.policyId && positiveInt(params.get('version')) === version.version &&
      version.requiresAcknowledgement && (!version.isAcknowledged || this.replay());
  };

  readonly refreshedAcknowledgement = computed(() => {
    const view = this.view();
    return this.submissionRecorded() && view.state === 'ready' && view.data.kind === 'version' &&
      view.data.record.isAcknowledged;
  });

  readonly pendingVerification = computed(() => {
    const view = this.view();
    return this.submissionRecorded() && view.state === 'ready' && view.data.kind === 'version' &&
      !view.data.record.isAcknowledged;
  });

  constructor() {
    effect(() => {
      if (this.refreshedAcknowledgement()) {
        afterNextRender(() => this.status()?.nativeElement.focus(), { injector: this.injector });
      }
    });
  }

  onAcknowledged(version: PolicyVersion): void {
    if (!this.canSubmit(version)) return;
    this.submissionRecorded.set(true);
    this.reload();
  }

  reload(): void {
    this.refresh.next();
  }
}
