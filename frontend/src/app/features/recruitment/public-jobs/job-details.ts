import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

import { ActivatedRoute, RouterLink } from '@angular/router';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { catchError, distinctUntilChanged, map, of, Subject, switchMap, startWith } from 'rxjs';

import { BRAND } from '../../../core/config/brand';
import { AuthService } from '../../../core/auth/auth.service';

import { EMPLOYMENT_TYPE_LABELS, EmploymentType, PublicJobDetails } from './public-jobs.models';

import { PublicJobsService } from './public-jobs.service';

@Component({
  selector: 'app-job-details',
  imports: [RouterLink, DatePipe],
  templateUrl: './job-details.html',
  styleUrl: './job-details.scss',
})
export class JobDetails implements OnInit {
  private readonly api = inject(PublicJobsService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = new Subject<void>();

  readonly auth = inject(AuthService);
  readonly brand = BRAND;

  readonly job = signal<PublicJobDetails | null>(null);
  readonly loading = signal(true);
  readonly unavailable = signal(false);
  readonly error = signal('');

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => params.get('jobId') ?? ''),
        distinctUntilChanged(),
        switchMap((jobId) =>
          this.reload.pipe(
            startWith(undefined),
            switchMap(() => {
              this.loading.set(true);
              this.unavailable.set(false);
              this.error.set('');
              this.job.set(null);

              if (!this.isGuid(jobId)) {
                this.unavailable.set(true);
                return of(null);
              }

              return this.api.getDetails(jobId).pipe(
                catchError((error: unknown) => {
                  if (error instanceof HttpErrorResponse && error.status === 404) {
                    this.unavailable.set(true);
                  } else {
                    this.error.set('Job details could not be loaded. Please try again.');
                  }

                  return of(null);
                }),
              );
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((job) => {
        this.job.set(job);
        this.loading.set(false);
      });
  }

  retry(): void {
    this.reload.next();
  }

  employmentLabel(value: string): string {
    return EMPLOYMENT_TYPE_LABELS[value as EmploymentType] ?? value;
  }

  private isGuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  }
}
