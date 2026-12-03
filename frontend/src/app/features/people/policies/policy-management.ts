import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, combineLatest, distinctUntilChanged, finalize, map, takeUntil } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { employeeGuid } from '../employees/employee-view';
import { PolicyApiService } from './policy-api.service';
import { PolicyDetails, PolicyDraft, PolicyVersion } from './policy.models';
import { PolicyRead, policyQuery, policyRead } from './policy-read';

type Mode = 'create' | 'edit' | 'publish';
interface PolicyContext { id: string | undefined; actorId: string; }
type Recovery = 'reload' | 'find' | null;

const initialDraft: PolicyDraft = {
  title: '', content: '', requiresAcknowledgement: true,
  visibleToEmployees: true, visibleToHr: true, visibleToCeo: true,
};

function canonicalRowVersion(value: string | null): value is string {
  return value?.length === 12 && /^[A-Za-z0-9+/]{10}[AEIMQUYcgkosw048]=$/.test(value);
}

function draftText(limit: number) {
  return (control: AbstractControl<string>) => {
    const text = control.value;
    return text.trim() && text.length <= limit ? null : { draftText: true };
  };
}

function draftAudience({ visibleToEmployees, visibleToHr, visibleToCeo, requiresAcknowledgement }: PolicyDraft): string {
  if (!visibleToEmployees && !visibleToHr && !visibleToCeo) return 'Select at least one audience.';
  if (requiresAcknowledgement && !visibleToEmployees && !visibleToHr) {
    return 'Select Employees or HR managers when acknowledgement is required.';
  }
  return '';
}

@Component({
  selector: 'app-policy-management',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './policy-management.html',
  styleUrl: './policy-management.scss',
})
export class PolicyManagement {
  private readonly api = inject(PolicyApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly profile = inject(AuthService).profile;
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly formBuilder = inject(FormBuilder).nonNullable;
  private readonly contextChanged = new Subject<void>();
  private readonly readAgain = new Subject<void>();
  private readonly reviewTrigger = viewChild<ElementRef<HTMLButtonElement>>('reviewTrigger');
  private readonly reviewHeading = viewChild<ElementRef<HTMLElement>>('reviewHeading');
  private readonly banner = viewChild<ElementRef<HTMLElement>>('banner');
  private context: PolicyContext | undefined;

  readonly mode: Mode = this.route.snapshot.data['policyMode'] === 'publish' ? 'publish'
    : this.route.snapshot.data['policyMode'] === 'edit' ? 'edit' : 'create';
  readonly heading = this.mode === 'create' ? 'Create policy draft'
    : this.mode === 'edit' ? 'Edit policy draft' : 'Publish policy';
  readonly listQuery = toSignal(this.route.queryParamMap.pipe(map(policyQuery)), {
    initialValue: policyQuery(this.route.snapshot.queryParamMap),
  });
  readonly policyId = signal<string | undefined>(undefined);
  private readonly available = signal(false);
  readonly authorized = computed(() => this.available() && !!this.context && this.matches(this.context));
  readonly canUseRowVersion = canonicalRowVersion;
  readonly view = signal<PolicyRead<PolicyDetails>>({ state: 'loading' });
  readonly busy = signal(false);
  readonly attempted = signal(false);
  readonly reviewing = signal(false);
  readonly confirmed = this.formBuilder.control(false);
  readonly error = signal('');
  readonly recovery = signal<Recovery>(null);
  readonly published = signal<PolicyVersion | null>(null);
  readonly form = this.formBuilder.group({
    title: [initialDraft.title, draftText(200)],
    content: [initialDraft.content, draftText(50000)],
    requiresAcknowledgement: initialDraft.requiresAcknowledgement,
    visibleToEmployees: initialDraft.visibleToEmployees,
    visibleToHr: initialDraft.visibleToHr,
    visibleToCeo: initialDraft.visibleToCeo,
  });

  constructor() {
    combineLatest([this.route.paramMap, toObservable(this.profile)]).pipe(
      map(([params, user]) => ({
        id: params.get('policyId'), actorId: user?.role === 'HRManager' && user.isActive && user.emailConfirmed
          ? user.userId : undefined,
      })),
      distinctUntilChanged((a, b) => a.id === b.id && a.actorId === b.actorId),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ id, actorId }) => {
      this.contextChanged.next();
      this.busy.set(false);
      this.readAgain.next();
      const policyId = id?.length === 36 ? employeeGuid(id) : undefined;
      this.context = actorId && (policyId || this.mode === 'create') ? { id: policyId, actorId } : undefined;
      this.policyId.set(policyId);
      this.available.set(!!this.context);
      this.view.set({ state: 'loading' });
      this.form.reset(initialDraft);
      this.resetReview();
      this.attempted.set(false);
      this.error.set('');
      this.recovery.set(null);
      this.published.set(null);
      if (!this.context) this.report(actorId ? 'This policy link is invalid.' : 'Only HR managers can manage policies.');
      else if (this.context.id) this.load(this.context.id);
    });
  }

  audienceError(): string {
    return draftAudience(this.form.getRawValue());
  }

  canPublish(record: PolicyDetails): boolean {
    const draft = record.draft;
    return !!draft && canonicalRowVersion(record.rowVersion) && (record.currentPublishedVersion ?? 0) < 2147483647 &&
      !!draft.title.trim() && draft.title.length <= 200 && !!draft.content.trim() &&
      draft.content.length <= 50000 && !draftAudience(draft);
  }

  save(): void {
    const context = this.context;
    if (!context || !this.matches(context) || this.busy() || this.recovery() || this.mode === 'publish') return;
    this.attempted.set(true);
    this.error.set('');
    if (this.form.invalid || this.audienceError()) {
      this.report('Review the highlighted draft fields before saving.');
      return;
    }
    const values = this.form.getRawValue();
    const draft = { ...values, title: values.title.trim(), content: values.content.trim() };

    if (context.id) {
      const read = this.view();
      if (read.state !== 'ready' || !canonicalRowVersion(read.data.rowVersion)) return;
      this.mutate(context, this.api.updateDraft(context.id, { ...draft, rowVersion: read.data.rowVersion }));
    } else {
      this.mutate(context, this.api.create(draft));
    }
  }

  openReview(): void {
    const read = this.view();
    if (!this.context || !this.matches(this.context) || this.mode !== 'publish' || this.recovery() ||
        this.busy() || this.published() || read.state !== 'ready' || !this.canPublish(read.data)) return;
    this.confirmed.reset();
    this.reviewing.set(true);
    this.error.set('');
    afterNextRender(() => this.reviewHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  publish(): void {
    const context = this.context;
    const read = this.view();
    if (!context?.id || !this.matches(context) || this.busy() || this.recovery() || this.published() ||
        this.mode !== 'publish' || !this.reviewing() || read.state !== 'ready' ||
        !this.canPublish(read.data) || !canonicalRowVersion(read.data.rowVersion)) return;
    if (!this.confirmed.value) {
      this.report('Confirm the draft and its audiences before publishing.');
      return;
    }
    this.error.set('');
    this.busy.set(true);
    this.api.publish(context.id, { rowVersion: read.data.rowVersion }).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.busy.set(false)),
    ).subscribe({
      next: (result) => {
        if (!this.matches(context)) return;
        const version = result?.data;
        if (!result?.success) this.handleFailure(result?.code);
        else if (version && version.policyId === context.id && Number.isInteger(version.version) &&
                 version.version > 0 && version.version <= 2147483647) {
          this.published.set(version);
          this.resetReview();
          this.load(version.policyId);
          this.focusBanner();
        } else this.handleFailure(undefined);
      },
      error: (error: unknown) => { if (this.matches(context)) this.handleFailure(error); },
    });
  }

  cancelReview(): void {
    this.resetReview();
    this.error.set('');
    afterNextRender(() => this.reviewTrigger()?.nativeElement.focus(), { injector: this.injector });
  }

  private resetReview(): void {
    this.reviewing.set(false);
    this.confirmed.reset();
  }

  reload(): void {
    const context = this.context;
    if (!context?.id || !this.matches(context) || this.busy()) return;
    this.resetReview();
    this.attempted.set(false);
    this.error.set('');
    this.recovery.set(null);
    this.load(context.id);
  }

  private matches(context: PolicyContext): boolean {
    const user = this.profile();
    const routeId = this.route.snapshot.paramMap.get('policyId')?.toLowerCase();
    return !this.destroyRef.destroyed && this.context === context && routeId === context.id &&
      user?.role === 'HRManager' && user.userId === context.actorId && user.isActive && user.emailConfirmed;
  }

  private load(id: string): void {
    const context = this.context;
    if (!context || !this.matches(context)) return;
    this.readAgain.next();
    policyRead(this.api.details(id).pipe(map((response) => ({
      ...response, data: response.data?.id === id ? response.data : null,
    })))).pipe(
      takeUntil(this.readAgain), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe((read) => {
      if (!this.matches(context)) return;
      this.view.set(read);
      if (read.state === 'ready' && this.mode === 'edit') {
        const { draft, currentVersion } = read.data;
        this.form.reset(draft ?? {
          ...initialDraft, title: currentVersion?.title ?? '', content: currentVersion?.content ?? '',
          requiresAcknowledgement: currentVersion?.requiresAcknowledgement ?? true,
          visibleToEmployees: false, visibleToHr: false, visibleToCeo: false,
        });
      }
    });
  }

  private mutate(context: PolicyContext, request: ReturnType<PolicyApiService['create']>): void {
    this.busy.set(true);
    request.pipe(takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        if (!this.matches(context)) return;
        const record = result?.data;
        const id = record?.id?.length === 36 ? employeeGuid(record.id) : undefined;
        if (!result?.success) this.failedSave(result?.code);
        else if (!id || (context.id && context.id !== id) || !record?.draft) this.failedSave(undefined);
        else void this.openSavedPolicy(context, id);
      },
      error: (error: unknown) => { if (this.matches(context)) this.failedSave(error); },
    });
  }

  private async openSavedPolicy(context: PolicyContext, id: string): Promise<void> {
    try {
      if (await this.router.navigate(['/workspace/people/policies', id], { queryParams: this.listQuery() })) return;
    } catch {
      // The save was confirmed even if navigation failed.
    }
    if (!this.matches(context)) return;
    this.busy.set(false);
    this.recovery.set(context.id ? 'reload' : 'find');
    this.report('Draft saved. Open the policy from the list or reload its details before continuing.');
  }

  private failedSave(error: unknown): void {
    this.busy.set(false);
    this.handleFailure(error);
  }

  private handleFailure(error: unknown): void {
    const status = error instanceof HttpErrorResponse ? error.status : error;
    if (status === 400 || status === 'ValidationError') {
      if (this.mode === 'publish') {
        this.resetReview();
        this.recovery.set('reload');
        this.report('The server rejected the publication. Reload and review the current draft.');
      } else this.report('The server rejected the draft. Review the fields and audiences.');
    } else if (status === 409 || status === 'Conflict' || status === 404 || status === 'NotFound') {
      this.resetReview();
      this.recovery.set(this.context?.id ? 'reload' : 'find');
      this.report('The policy changed or is unavailable. Check the latest policy state before continuing.');
    } else if (status === 401 || status === 403 || status === 'Forbidden') {
      this.resetReview();
      this.recovery.set(this.context?.id ? 'reload' : 'find');
      this.report('Your account is no longer authorized to complete this action.');
    } else {
      this.resetReview();
      this.recovery.set(this.context?.id ? 'reload' : 'find');
      this.report(this.context?.id
        ? 'The result could not be confirmed. Reload to check the saved draft and publication history before making another change.'
        : 'The result could not be confirmed. Check the policy list for the draft before creating another one.');
    }
  }

  private report(message: string): void {
    this.error.set(message);
    this.focusBanner();
  }

  private focusBanner(): void {
    afterNextRender(() => this.banner()?.nativeElement.focus(), { injector: this.injector });
  }
}
