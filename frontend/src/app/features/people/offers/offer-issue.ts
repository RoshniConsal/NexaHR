import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, distinctUntilChanged, finalize, map, of, startWith, switchMap, tap } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { InterviewApiService } from '../interviews/interview-api.service';
import { OfferApiService } from './offer-api.service';
import { loadOfferIssueContext } from './offer-issue-context';
import { IssueOfferRequest, ReissueOfferRequest } from './offer.models';
import { offerDate, offerGuid, offerListQuery, offerMutationError, offerView } from './offer-view';

const offerPath = '/workspace/people/offers';

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(day.valueOf()) && day.toISOString().slice(0, 10) === value;
}

function colomboDay(now: number): string {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}

@Component({
  selector: 'app-offer-issue',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './offer-issue.html',
  styleUrls: ['./offer-screens.scss', './offer-workflow.scss'],
})
export class OfferIssue {
  private readonly api = inject(OfferApiService);
  private readonly interviews = inject(InterviewApiService);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refresh = new Subject<void>();
  private routeContext = 0;

  readonly listPath = offerPath;
  readonly date = offerDate;
  readonly submitting = signal(false);
  readonly saved = signal(false);
  readonly reviewed = signal(false);
  readonly validation = signal('');
  readonly failure = signal<ReturnType<typeof offerMutationError> | null>(null);
  readonly form = inject(FormBuilder).nonNullable.group({
    proposedJoiningDate: '', terms: '', selectionReason: '', deadlineFormat: 'date',
    deadlineDate: '', deadlineTime: '', candidateInterestConfirmation: '', confirmed: false,
  });

  readonly view = toSignal(this.route.paramMap.pipe(
    map((params) => offerGuid(params.get('applicationId'))),
    distinctUntilChanged(),
    tap(() => {
      this.routeContext++;
      this.form.reset();
      this.reviewed.set(false);
      this.validation.set('');
      this.saved.set(false);
      this.failure.set(null);
    }),
    switchMap((id) => id
      ? this.refresh.pipe(startWith(undefined), switchMap(() =>
        offerView(loadOfferIssueContext(this.http, this.api, this.interviews, id), 'issue')))
      : of({ state: 'error' as const, message: 'Application not found.' })),
  ), { initialValue: { state: 'loading' } });

  reload(): void {
    if (this.submitting() || this.saved()) return;
    this.failure.set(null);
    this.edit();
    this.refresh.next();
  }

  edit(): void {
    this.reviewed.set(false);
    this.form.controls.confirmed.setValue(false);
  }

  review(): void {
    const view = this.view();
    if (view.state === 'ready' && !view.data.blocker && this.buildRequest() && !this.failure()?.conflict) {
      this.reviewed.set(true);
    }
  }

  submit(): void {
    const view = this.view();
    if (view.state !== 'ready' || view.data.blocker || this.submitting() || this.saved() ||
      this.failure()?.conflict || !this.reviewed() || this.auth.profile()?.role !== 'HRManager') return;
    if (!this.form.controls.confirmed.value) {
      this.validation.set('Confirm that the reviewed offer should be issued.');
      return;
    }
    const request = this.buildRequest();
    if (!request) return;
    const { applicationId } = view.data.application;
    const context = this.routeContext;
    this.failure.set(null);
    this.submitting.set(true);
    this.api.issue(applicationId, request).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.submitting.set(false)),
    ).subscribe({
      next: (offer) => {
        if (context !== this.routeContext) return;
        // A successful HTTP response must never unlock a second issuance.
        this.saved.set(true);
        if (!offerGuid(offer?.offerId ?? null) || !Number.isInteger(offer?.version) || offer.version < 1) {
          this.failure.set({ message: 'The offer was submitted. Open the offer list to verify the resulting version.', conflict: false });
          return;
        }
        const listQuery = offerListQuery(this.route.snapshot.queryParamMap);
        void this.router.navigate([offerPath, offer.offerId], {
          queryParams: { ...listQuery, applicationId, version: offer.version },
          state: { offerIssued: view.data.existing ? 'reissued' : 'issued' },
        });
      },
      error: (error: unknown) => {
        if (context === this.routeContext) this.failure.set(offerMutationError(error, 'issue'));
      },
    });
  }

  private buildRequest(): IssueOfferRequest | ReissueOfferRequest | null {
    this.validation.set('');
    const view = this.view();
    if (view.state !== 'ready' || !view.data.application.rowVersion) return null;
    const values = this.form.getRawValue();
    const now = Date.now();
    const timestampMode = values.deadlineFormat === 'timestamp';
    const deadlineDate = timestampMode ? values.deadlineTime.slice(0, 10) : values.deadlineDate;
    const validTime = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(values.deadlineTime);
    const deadline = validDate(deadlineDate) && (!timestampMode || validTime)
      ? Date.parse(timestampMode ? values.deadlineTime + ':00+05:30' : deadlineDate + 'T23:59:59+05:30')
      : NaN;
    const terms = values.terms;
    const selectionReason = values.selectionReason;
    const interest = values.candidateInterestConfirmation;
    const error =
      !validDate(values.proposedJoiningDate) || values.proposedJoiningDate < colomboDay(now)
        ? 'Enter a valid joining date on or after today in Colombo.'
      : !terms.trim() || terms.length > 20000 ? 'Enter offer terms of up to 20000 characters.'
      : !selectionReason.trim() || selectionReason.length > 2000 ? 'Enter a private selection reason of up to 2000 characters.'
      : !Number.isFinite(deadline) || deadline <= now ? 'Enter a response deadline in the future.'
      : deadlineDate > values.proposedJoiningDate ? 'The response deadline cannot follow the joining date.'
      : view.data.existing && (!interest.trim() || interest.length > 2000)
        ? 'Enter candidate interest confirmation of up to 2000 characters.'
      : '';
    if (error) {
      this.validation.set(error);
      return null;
    }

    const fields = {
      proposedJoiningDate: values.proposedJoiningDate, terms, selectionReason,
      applicationRowVersion: view.data.application.rowVersion,
      ...(timestampMode ? { responseDeadlineUtc: new Date(deadline).toISOString() } : { responseDeadlineDate: deadlineDate }),
    };
    const offerRowVersion = view.data.existing?.hrDetails?.offerRowVersion;
    return offerRowVersion ? { ...fields, offerRowVersion, candidateInterestConfirmation: interest } : fields;
  }
}
