import { DOCUMENT } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterLink } from '@angular/router';
import { EMPTY, Subject, catchError, concat, distinctUntilChanged, filter, finalize, ignoreElements, map, of, startWith, switchMap, takeUntil, tap, timer } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { getInterviewApplication } from '../interviews/interview-application';
import { OfferApiService } from './offer-api.service';
import { saveOfferDocument } from './offer-document';
import { canReissueStatus } from './offer-issue-context';
import { OfferDetailsResponse, OfferResponseDecision, OfferResponseResult } from './offer.models';
import { offerActions, offerDate, offerGuid, offerListQuery, offerMutationError, offerStatuses, offerTimestamp, offerView, positiveInt32 } from './offer-view';

function canWithdrawVersion(offer: OfferDetailsResponse, now: number): boolean {
  const issued = offer.history[0];
  return offer.version === offer.currentVersion && offer.status === 'AwaitingResponse' &&
    offer.response === null && !!offer.rowVersion && !!offer.hrDetails?.applicationRowVersion &&
    Date.parse(offer.responseDeadlineUtc) > now && Date.parse(offer.issuedAtUtc) <= now &&
    offer.history.length === 1 && issued.sequence === 1 && issued.action === 'Issued' &&
    issued.newStatus === 'AwaitingResponse' && Date.parse(issued.createdAtUtc) <= now;
}

function canRespondToVersion(offer: OfferDetailsResponse, now: number): boolean {
  return offer.isResponseAllowed && offer.version === offer.currentVersion &&
    Number.isInteger(offer.version) && offer.version > 0 && offer.status === 'AwaitingResponse' &&
    offer.response === null && !!offer.rowVersion && Date.parse(offer.responseDeadlineUtc) > now;
}

function acceptedForActivation(offer: OfferDetailsResponse): boolean {
  return offer.status === 'Accepted' && offer.version === offer.currentVersion &&
    !!offerGuid(offer.applicationId) && !!offerGuid(offer.offerVersionId) &&
    !!offer.rowVersion && !!offer.hrDetails?.applicationRowVersion &&
    offer.response?.decision === 'Accept' && offer.response.acknowledgedTerms &&
    offer.response.version === offer.version &&
    Date.parse(offer.response.respondedAtUtc) < Date.parse(offer.responseDeadlineUtc);
}

@Component({
  selector: 'app-offer-details',
  imports: [RouterLink, ReactiveFormsModule],
  templateUrl: './offer-details.html',
  styleUrls: ['./offer-screens.scss', './offer-workflow.scss'],
})
export class OfferDetails {
  private readonly api = inject(OfferApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly refresh = new Subject<void>();
  private readonly selectionChanged = new Subject<void>();
  private readonly profile = inject(AuthService).profile;
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly confirmationHeading = viewChild<ElementRef<HTMLHeadingElement>>('responseConfirmation');
  private readonly termsCheckbox = viewChild<ElementRef<HTMLInputElement>>('termsCheckbox');
  private readonly applicationReady = signal(false);
  private readonly activationReady = signal(false);
  private readonly now = toSignal(timer(1000, 1000).pipe(map(() => Date.now())), { initialValue: Date.now() });
  private routeContext = 0;
  readonly withdrawalOpen = signal(false);
  readonly submitting = signal(false);
  readonly failure = signal<ReturnType<typeof offerMutationError> | null>(null);
  readonly eligibilityFailure = signal('');
  readonly validation = signal('');
  readonly success = signal('');
  readonly withdrawal = inject(FormBuilder).nonNullable.group({ reason: '', confirmed: false });
  readonly acknowledgement = inject(FormBuilder).nonNullable.group({ terms: false });
  readonly decision = signal<OfferResponseDecision | null>(null);
  readonly responseError = signal<ReturnType<typeof offerMutationError> | null>(null);
  readonly responseValidation = signal('');
  readonly recordedResponse = signal<OfferResponseResult | null>(null);
  readonly downloading = signal(false);
  readonly downloadError = signal('');

  readonly date = offerDate;
  readonly timestamp = offerTimestamp;
  readonly statusLabels = offerStatuses;
  readonly actionLabels = offerActions;
  readonly isHr = computed(() => this.profile()?.role === 'HRManager');
  readonly isCandidate = computed(() => this.profile()?.role === 'Candidate');
  readonly listQuery = toSignal(this.route.queryParamMap.pipe(map(offerListQuery)), {
    initialValue: offerListQuery(this.route.snapshot.queryParamMap),
  });

  readonly canRetry = toSignal(this.router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
    startWith(undefined),
    map(() => {
      const version = this.route.snapshot.queryParamMap.get('version');
      return !!offerGuid(this.route.snapshot.paramMap.get('offerId')) &&
        (version === null || positiveInt32(version) !== undefined);
    }),
  ), { initialValue: false });

  readonly view = toSignal(this.router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
    startWith(undefined),
    map(() => ({
      id: offerGuid(this.route.snapshot.paramMap.get('offerId')),
      version: this.route.snapshot.queryParamMap.get('version'),
    })),
    distinctUntilChanged((previous, next) => previous.id === next.id && previous.version === next.version),
    tap(() => {
      this.routeContext++;
      this.selectionChanged.next();
      this.resetWithdrawal();
      this.resetResponse();
      this.recordedResponse.set(null);
      this.downloadError.set('');
      const notice = this.router.currentNavigation()?.extras.state?.['offerIssued'];
      this.success.set(notice === 'issued' ? 'Offer issued.' : notice === 'reissued' ? 'Offer reissued.' : '');
    }),
    switchMap(({ id, version }) => {
      if (!id) return of({ state: 'error' as const, message: 'Offer not found.' });
      const exactVersion = positiveInt32(version);
      if (version !== null && exactVersion === undefined) {
        return of({ state: 'error' as const, message: 'Invalid offer version.' });
      }
      return this.refresh.pipe(
        startWith(undefined),
        switchMap(() => this.load(id, this.recordedResponse()?.version ?? exactVersion)),
      );
    }),
  ), { initialValue: { state: 'loading' } });

  readonly canWithdraw = computed(() => {
    const view = this.view();
    return this.isHr() && this.applicationReady() && view.state === 'ready' &&
      canWithdrawVersion(view.data, this.now());
  });

  readonly canRespond = computed(() => {
    const view = this.view();
    return this.isCandidate() && this.recordedResponse() === null &&
      view.state === 'ready' && canRespondToVersion(view.data, this.now());
  });

  readonly canDownload = computed(() => {
    const role = this.profile()?.role;
    return role === 'HRManager' || role === 'Candidate' || role === 'Employee';
  });

  readonly canOpenReissue = computed(() => {
    const view = this.view();
    return this.isHr() && view.state === 'ready' && !!view.data.hrDetails &&
      view.data.version === view.data.currentVersion && canReissueStatus(view.data.status);
  });
  readonly canOpenActivation = computed(() => this.isHr() && this.activationReady() && this.view().state === 'ready');

  reload(): void {
    if (this.submitting()) return;
    this.resetResponse();
    if (this.failure()?.conflict) {
      this.withdrawal.controls.confirmed.setValue(false);
      this.failure.set(null);
      this.validation.set('');
    }
    this.refresh.next();
  }

  chooseResponse(decision: OfferResponseDecision): void {
    if (!this.canRespond() || this.submitting() || this.responseError()?.conflict) return;
    if (!this.acknowledgement.controls.terms.value) {
      this.responseValidation.set('Acknowledge the terms of this version before choosing a response.');
      this.termsCheckbox()?.nativeElement.focus();
      return;
    }
    this.responseError.set(null);
    this.responseValidation.set('');
    this.decision.set(decision);
    afterNextRender(() => this.confirmationHeading()?.nativeElement.focus(), { injector: this.injector });
  }

  backToResponseChoices(): void {
    if (this.submitting() || this.responseError()?.conflict) return;
    this.decision.set(null);
    this.responseValidation.set('');
    this.responseError.set(null);
    this.termsCheckbox()?.nativeElement.focus();
  }

  submitResponse(): void {
    const view = this.view();
    const decision = this.decision();
    if (!this.isCandidate() || this.submitting() || this.responseError()?.conflict ||
      this.recordedResponse() || view.state !== 'ready' || !decision) return;
    if (!canRespondToVersion(view.data, Date.now())) {
      this.responseValidation.set('This version is no longer available for response. Reload the offer for its latest status.');
      return;
    }
    if (!this.acknowledgement.controls.terms.value) {
      this.responseValidation.set('Acknowledge the terms of this version before confirming.');
      this.termsCheckbox()?.nativeElement.focus();
      return;
    }

    const { offerId, version, rowVersion } = view.data;
    const context = this.routeContext;
    this.responseError.set(null);
    this.responseValidation.set('');
    this.success.set('');
    this.submitting.set(true);
    this.api.respond(offerId, { version, rowVersion, decision, acknowledgedTerms: true }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.submitting.set(false)),
    ).subscribe({
      next: (result) => {
        if (context !== this.routeContext) return;
        if (result?.offerId !== offerId || result.version !== version ||
          result.status !== (decision === 'Accept' ? 'Accepted' : 'Declined') ||
          result.response?.version !== version || result.response.decision !== decision) {
          this.responseError.set({
            message: 'The response could not be verified. Reload the offer before taking further action.',
            conflict: true,
          });
          return;
        }
        this.resetResponse();
        this.recordedResponse.set(result);
        this.success.set(decision === 'Accept' ? 'Offer accepted.' : 'Offer declined.');
        this.refresh.next();
      },
      error: (error: unknown) => {
        if (context === this.routeContext) this.responseError.set(offerMutationError(error));
      },
    });
  }

  downloadDocument(): void {
    const view = this.view();
    if (!this.canDownload() || this.downloading() || view.state !== 'ready') return;
    const { offerId, version } = view.data;
    this.downloadError.set('');
    this.downloading.set(true);
    this.api.downloadDocument(offerId, { version }).pipe(
      tap((result) => saveOfferDocument(this.document, result, version)),
      takeUntil(this.selectionChanged),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.downloading.set(false)),
    ).subscribe({
      error: (error: unknown) => this.downloadError.set(offerMutationError(error).message),
    });
  }

  closeWithdrawal(): void {
    if (!this.submitting() && !this.failure()?.conflict) this.resetWithdrawal();
  }

  withdraw(): void {
    const view = this.view();
    if (!this.canWithdraw() || view.state !== 'ready' || !canWithdrawVersion(view.data, Date.now()) ||
      !this.withdrawalOpen() || this.submitting() || this.failure()?.conflict) return;
    const { reason, confirmed } = this.withdrawal.getRawValue();
    if (!reason.trim() || reason.length > 2000 || !confirmed) {
      this.validation.set('Enter a withdrawal reason of up to 2000 characters and confirm the withdrawal.');
      return;
    }
    const { offerId, version, rowVersion } = view.data;
    const context = this.routeContext;
    this.validation.set('');
    this.failure.set(null);
    this.success.set('');
    this.submitting.set(true);
    this.api.withdraw(offerId, { version, reason: reason.trim(), rowVersion }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.submitting.set(false)),
    ).subscribe({
      next: () => {
        if (context !== this.routeContext) return;
        this.resetWithdrawal();
        this.success.set('Offer withdrawn.');
        this.refresh.next();
      },
      error: (error: unknown) => {
        if (context === this.routeContext) this.failure.set(offerMutationError(error));
      },
    });
  }

  private resetWithdrawal(): void {
    this.withdrawalOpen.set(false);
    this.failure.set(null);
    this.validation.set('');
    this.withdrawal.reset();
  }

  private resetResponse(): void {
    this.acknowledgement.reset();
    this.decision.set(null);
    this.responseError.set(null);
    this.responseValidation.set('');
  }

  private load(id: string, version: number | undefined) {
    return offerView(this.api.getDetails(id, { version }), 'details').pipe(
      switchMap((view) => {
        this.applicationReady.set(false);
        this.activationReady.set(false);
        this.eligibilityFailure.set('');
        if (view.state !== 'ready' || !this.isHr()) return of(view);
        const offer = view.data;
        const checkWithdrawal = canWithdrawVersion(offer, Date.now());
        const checkActivation = acceptedForActivation(offer);
        if (!checkWithdrawal && !checkActivation) return of(view);
        return concat(of(view), getInterviewApplication(this.http, offer.applicationId).pipe(
          tap((application) => {
            if (application?.applicationId !== offer.applicationId ||
              application.rowVersion !== offer.hrDetails?.applicationRowVersion) {
              this.eligibilityFailure.set('Application state could not be verified. Reload the latest offer.');
              return;
            }
            this.applicationReady.set(checkWithdrawal && application.stage === 'OfferSent');
            this.activationReady.set(checkActivation && application.stage === 'OfferAccepted');
          }),
          catchError((error: unknown) => {
            this.eligibilityFailure.set(offerMutationError(error).message);
            return EMPTY;
          }),
          ignoreElements(),
        ));
      }),
    );
  }
}
