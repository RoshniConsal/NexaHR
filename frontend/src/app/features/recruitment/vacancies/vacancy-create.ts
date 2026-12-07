import type { Observable } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { expand, reduce, EMPTY } from 'rxjs';

import {
  EMPLOYMENT_TYPES,
  EMPLOYMENT_TYPE_LABELS,
  WORK_MODES,
  type EmploymentType,
  type WorkMode,
} from '../public-jobs/public-jobs.models';

import {
  interviewCriteria,
  revisionToken,
  type CreateVacancyRequest,
  type CreateVacancyResponse,
  type UpdateVacancyResponse,
  type VacancyOperation,
  type DepartmentLookupItem,
  type VacancyDetails,
} from './vacancy.models';

import { VacancyService } from './vacancy.service';

export function colomboToday(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());

  const part = (name: string) => parts.find((item) => item.type === name)?.value ?? '';

  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function parseSkills(value: string): string[] {
  const unique = new Map<string, string>();

  for (const entry of value.split(/[\r\n]+/)) {
    const skill = entry.trim();

    if (skill && !unique.has(skill.toLowerCase())) {
      unique.set(skill.toLowerCase(), skill);
    }
  }

  return [...unique.values()];
}

@Component({
  selector: 'app-vacancy-create',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './vacancy-create.html',
  styleUrl: './vacancy-create.scss',
})
export class VacancyCreate {
  private readonly api = inject(VacancyService);
  private readonly route = inject(ActivatedRoute);

  readonly vacancyId = this.route.snapshot.paramMap.get('vacancyId');

  readonly isEdit = this.vacancyId !== null;

  readonly original = signal<VacancyDetails | null>(null);
  readonly loadingVacancy = signal(false);
  readonly loadError = signal('');
  readonly stale = signal(false);
  readonly uncertainCreate = signal(false);
  readonly savedId = signal<string | null>(null);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly employmentTypes = EMPLOYMENT_TYPES;
  readonly employmentLabels = EMPLOYMENT_TYPE_LABELS;
  readonly workModes = WORK_MODES;

  readonly departments = signal<DepartmentLookupItem[]>([]);
  readonly loadingDepartments = signal(true);
  readonly departmentError = signal('');
  readonly saving = signal(false);
  readonly error = signal('');
  readonly success = signal('');

  get today(): string {
    return colomboToday();
  }

  readonly form = this.fb.group({
    departmentId: this.fb.nonNullable.control('', Validators.required),
    title: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(200)]),
    employmentType: this.fb.nonNullable.control<EmploymentType>('FullTime', Validators.required),
    workMode: this.fb.nonNullable.control<WorkMode>('Onsite', Validators.required),
    location: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(200)]),
    openings: this.fb.control<number | null>(1, [
      Validators.required,
      Validators.min(1),
      Validators.max(2147483647),
    ]),
    minimumExperienceYears: this.fb.control<number | null>(null, [
      Validators.min(0),
      Validators.max(999.99),
    ]),
    closingDate: this.fb.nonNullable.control('', Validators.required),
    description: this.fb.nonNullable.control('', [
      Validators.required,
      Validators.maxLength(10000),
    ]),
    hiringReason: this.fb.nonNullable.control('', [
      Validators.required,
      Validators.maxLength(2000),
    ]),
    requiredSkills: this.fb.nonNullable.control(''),
    preferredSkills: this.fb.nonNullable.control(''),
    interviewCriteria: this.fb.array<ReturnType<VacancyCreate['criterionForm']>>([]),
  });

  readonly scorecard = this.form.controls.interviewCriteria;

  private criterionForm(label = '', weight = 1) {
    return this.fb.nonNullable.group({ label, weight });
  }

  addCriterion(): void {
    if (this.scorecard.length >= 100 || this.saving() || this.form.disabled) return;
    this.scorecard.push(this.criterionForm());
    this.scorecard.markAsDirty();
  }

  removeCriterion(index: number): void {
    if (this.saving() || this.form.disabled) return;
    this.scorecard.removeAt(index);
    this.scorecard.markAsDirty();
  }

  scorecardError(): string {
    if (this.scorecard.length > 100) return 'Use at most 100 interview criteria.';

    const labels = new Set<string>();
    for (const { label } of this.scorecard.getRawValue()) {
      const trimmed = label.trim();
      if (!trimmed || trimmed.length > 200) {
        return 'Each interview criterion needs a label of 1 to 200 characters.';
      }
      const key = trimmed.toLowerCase();
      if (labels.has(key)) return 'Interview criterion labels must be unique (ignoring case).';
      labels.add(key);
    }
    return '';
  }

  constructor() {
    this.loadDepartments();

    if (this.isEdit) {
      this.loadVacancy();
    }
  }

  canLeave(): boolean {
    if (this.saving()) {
      return false;
    }

    return (
      !this.form.dirty || !!this.success() || window.confirm('Discard unsaved vacancy changes?')
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  protectUnsavedChanges(event: BeforeUnloadEvent): void {
    if (this.saving() || (this.form.dirty && !this.success())) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  loadVacancy(): void {
    if (!this.vacancyId || this.saving() || this.loadingVacancy()) {
      return;
    }

    if (this.form.dirty && !window.confirm('Reload and discard unsaved changes?')) {
      return;
    }

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(this.vacancyId)) {
      this.loadError.set('Invalid vacancy identifier.');
      return;
    }

    this.loadingVacancy.set(true);
    this.loadError.set('');
    this.error.set('');
    this.stale.set(false);
    this.original.set(null);

    this.api
      .getDetails(this.vacancyId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (item) => {
          this.loadingVacancy.set(false);

          if (item.status === 'PendingApproval' || item.status === 'Closed') {
            this.loadError.set('This vacancy cannot be edited in its current status.');
            return;
          }

          this.original.set(item);

          this.scorecard.clear();
          for (const criterion of interviewCriteria(item.criteria)) {
            this.scorecard.push(this.criterionForm(criterion.label, criterion.weight));
          }

          this.form.reset({
            departmentId: item.departmentId,
            title: item.title,
            employmentType: item.employmentType,
            workMode: item.workMode,
            location: item.location,
            openings: item.openings,
            minimumExperienceYears: item.minimumExperienceYears,
            closingDate: item.closingDate,
            description: item.description,
            hiringReason: item.hiringReason,
            requiredSkills: item.requiredSkills.join('\n'),
            preferredSkills: item.preferredSkills.join('\n'),
            interviewCriteria: this.scorecard.getRawValue(),
          });
        },
        error: (error: HttpErrorResponse) => {
          this.loadingVacancy.set(false);

          this.loadError.set(
            error.status === 404
              ? 'Vacancy not found.'
              : error.status === 403
                ? 'You do not have permission to edit this vacancy.'
                : 'Unable to load vacancy. Please try again.',
          );
        },
      });
  }

  loadDepartments(): void {
    this.loadingDepartments.set(true);
    this.departmentError.set('');
    this.departments.set([]);

    this.api
      .listDepartments(1, 100)
      .pipe(
        expand((response) =>
          response.page * response.pageSize < response.totalCount
            ? this.api.listDepartments(response.page + 1, 100)
            : EMPTY,
        ),
        reduce((items, response) => [...items, ...response.items], [] as DepartmentLookupItem[]),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (items) => {
          const active = items.filter((item) => !item.isArchived);

          this.departments.set(active);
          this.loadingDepartments.set(false);

          if (!active.length) {
            this.departmentError.set(
              'No active departments are available. Create an active department first.',
            );
          }
        },
        error: () => {
          this.loadingDepartments.set(false);
          this.departmentError.set('Unable to load departments. Please try again.');
        },
      });
  }

  save(): void {
    if (
      this.saving() ||
      this.success() ||
      this.loadingDepartments() ||
      this.departmentError() ||
      this.loadingVacancy() ||
      this.loadError() ||
      this.stale() ||
      this.uncertainCreate() ||
      (this.isEdit && !this.original())
    ) {
      return;
    }

    this.error.set('');
    this.form.markAllAsTouched();

    if (this.form.invalid) {
      this.error.set('Please complete all required fields correctly.');
      return;
    }

    const sendScorecard = !this.isEdit || this.scorecard.dirty;
    if (sendScorecard && this.scorecardError()) return;

    const value = this.form.getRawValue();

    const title = value.title.trim();
    const location = value.location.trim();
    const description = value.description.trim();
    const hiringReason = value.hiringReason.trim();

    if (!title || !location || !description || !hiringReason) {
      this.error.set('Required text fields cannot contain only spaces.');
      return;
    }

    if (!this.departments().some((item) => item.departmentId === value.departmentId)) {
      this.error.set('Select an active department.');
      return;
    }

    if (value.openings === null || !Number.isInteger(value.openings) || value.openings < 1) {
      this.error.set('Openings must be a positive whole number.');
      return;
    }

    const experience = value.minimumExperienceYears;

    if (
      experience !== null &&
      (!Number.isFinite(experience) ||
        Math.abs(experience * 100 - Math.round(experience * 100)) > 0.000001)
    ) {
      this.error.set('Experience must have at most two decimal places.');
      return;
    }

    const closingDate = new Date(`${value.closingDate}T00:00:00Z`);

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(value.closingDate) ||
      !Number.isFinite(closingDate.getTime()) ||
      closingDate.toISOString().slice(0, 10) !== value.closingDate
    ) {
      this.error.set('Enter a valid closing date.');
      return;
    }

    if (value.closingDate < this.today) {
      this.error.set('Closing date cannot be in the past.');
      return;
    }

    const requiredSkills = parseSkills(value.requiredSkills);
    const preferredSkills = parseSkills(value.preferredSkills);

    if (
      requiredSkills.length > 100 ||
      preferredSkills.length > 100 ||
      [...requiredSkills, ...preferredSkills].some((skill) => skill.length > 200)
    ) {
      this.error.set('Use at most 100 skills per category and 200 characters per skill.');
      return;
    }

    const required = new Set(requiredSkills.map((skill) => skill.toLowerCase()));

    if (preferredSkills.some((skill) => required.has(skill.toLowerCase()))) {
      this.error.set('A skill cannot be both required and preferred.');
      return;
    }

    const request: CreateVacancyRequest = {
      departmentId: value.departmentId,
      title,
      employmentType: value.employmentType,
      workMode: value.workMode,
      location,
      openings: value.openings,
      minimumExperienceYears: experience,
      closingDate: value.closingDate,
      description,
      hiringReason,
      requiredSkills,
      preferredSkills,
    };

    if (sendScorecard) {
      request.interviewCriteria = value.interviewCriteria.map(({ label, weight }) => ({
        label: label.trim(),
        weight,
      }));
    }

    this.saving.set(true);

    const original = this.original();

    const saveRequest$: Observable<
      VacancyOperation<CreateVacancyResponse | UpdateVacancyResponse>
    > =
      this.isEdit && original
        ? this.api.update(original.vacancyId, {
            ...request,
            ...revisionToken(original),
          })
        : this.api.create(request);

    saveRequest$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        this.saving.set(false);

        if (!response.success || !response.vacancy) {
          this.error.set(response.message || 'Unable to save vacancy.');
          return;
        }

        this.savedId.set(response.vacancy.vacancyId);

        this.success.set(
          this.isEdit
            ? `${response.vacancy.title} updated successfully. Current status: ${response.vacancy.status}.`
            : `${response.vacancy.title} created successfully as a draft.`,
        );

        this.form.markAsPristine();
        this.form.disable();
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);

        if (this.isEdit && error.status === 409) {
          this.stale.set(true);
          this.error.set(
            'The vacancy has changed. Reload the latest revision before saving again.',
          );
          return;
        }

        if (error.status === 0 || error.status >= 500) {
          if (this.isEdit) {
            this.stale.set(true);
          } else {
            this.uncertainCreate.set(true);
          }

          this.error.set(
            'The save could not be confirmed. Check the vacancy list or reload the latest vacancy before retrying.',
          );
          return;
        }

        const message = error.error?.message;

        this.error.set(
          error.status === 403
            ? 'You do not have permission to save this vacancy.'
            : typeof message === 'string' && message.trim()
              ? message
              : 'Unable to save vacancy. Review the request before retrying.',
        );
      },
    });
  }
}
