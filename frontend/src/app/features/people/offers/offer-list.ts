import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subject, map, startWith, switchMap, tap } from 'rxjs';

import { AuthService } from '../../../core/auth/auth.service';
import { OfferApiService } from './offer-api.service';
import { OfferListResponse } from './offer.models';
import { offerDate, offerListQuery, offerStatuses, offerTimestamp, offerView, statuses } from './offer-view';

@Component({
  selector: 'app-offer-list',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './offer-list.html',
  styleUrl: './offer-screens.scss',
})
export class OfferList {
  private readonly api = inject(OfferApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly refresh = new Subject<void>();

  readonly profile = inject(AuthService).profile;
  readonly statuses = statuses;
  readonly statusLabels = offerStatuses;
  readonly date = offerDate;
  readonly timestamp = offerTimestamp;
  readonly form = inject(FormBuilder).nonNullable.group({ status: '', pageSize: 20 });
  private readonly query = this.route.queryParamMap.pipe(map(offerListQuery));
  readonly scope = toSignal(this.query, { initialValue: offerListQuery(this.route.snapshot.queryParamMap) });
  readonly view = toSignal(this.query.pipe(
    tap(({ status, pageSize }) => this.form.setValue({ status: status ?? '', pageSize })),
    switchMap((query) => this.refresh.pipe(
      startWith(undefined),
      switchMap(() => offerView(this.api.list(query), 'list')),
    )),
  ), { initialValue: { state: 'loading' } });

  applyFilters(): void {
    const { applicationId, vacancyId } = this.scope();
    const { status, pageSize } = this.form.getRawValue();
    void this.router.navigate([], {
      relativeTo: this.route, queryParams: { applicationId, vacancyId, status: status || null, pageSize },
    });
  }

  clearFilters(): void {
    this.form.reset();
    void this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  reload(): void {
    this.refresh.next();
  }

  goToPage(page: number): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { page }, queryParamsHandling: 'merge' });
  }

  pageCount(result: OfferListResponse): number {
    return Math.max(1, Math.ceil(result.totalCount / result.pageSize));
  }
}
