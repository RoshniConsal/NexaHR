import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../../core/auth/auth.service';
import type { Observable } from 'rxjs';
import {
  takeUntilDestroyed,
} from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import {
  DepartmentsApiService,
} from '../../services/departments-api.service';

import type {
  DepartmentResponse,
  DepartmentOperationResponse,
  UpdateDepartmentRequest,
} from '../../models/departments.models';

@Component({
  selector: 'app-departments',
  standalone: true,
  imports: [FormsModule, DatePipe],
  templateUrl: './departments.html',
  styleUrl: './departments.scss',
})
export class Departments {
  private readonly api = inject(DepartmentsApiService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  readonly departments = signal<DepartmentResponse[]>([]);
  readonly selectedDepartment =
    signal<DepartmentResponse | null>(null);

  readonly loading = signal(false);
  readonly error = signal('');
  readonly totalCount = signal(0);
  readonly page = signal(1);
  readonly pageSize = 20;

  readonly saving = signal(false);
  readonly refreshRequired = signal(false);
  readonly actionError = signal('');
  readonly actionSuccess = signal('');
  readonly action =
    signal<'create' | 'edit' | 'archive' | null>(null);

  name = '';
  description = '';
  reason = '';

  search = '';
  includeArchived = false;

  private appliedSearch = '';
  private appliedIncludeArchived = false;

  constructor() {
    this.load();
  }

  load(): void {
    if (this.loading() || this.saving()) {
      return;
    }

    if (this.search.trim().length > 150) {
      this.error.set(
        'Search must not exceed 150 characters.',
      );
      return;
    }

    this.appliedSearch = this.search.trim();
    this.appliedIncludeArchived = this.includeArchived;

    this.fetchPage(1);
  }

  retry(): void {
    this.fetchPage(this.page());
  }

  clearFilters(): void {
    if (this.loading() || this.saving()) {
      return;
    }

    this.search = '';
    this.includeArchived = false;
    this.load();
  }

  totalPages(): number {
    return Math.max(
      1,
      Math.ceil(this.totalCount() / this.pageSize),
    );
  }

  goToPage(page: number): void {
    if (
      this.loading() ||
      this.saving() ||
      !Number.isInteger(page) ||
      page < 1 ||
      page > this.totalPages() ||
      page > 100000
    ) {
      return;
    }

    this.fetchPage(page);
  }

  openDepartment(department: DepartmentResponse): void {
    if (this.loading() || this.saving()) {
      return;
    }

    const current = this.departments().find(
      item => item.departmentId === department.departmentId,
    );

    if (current) {
      this.cancelAction();
      this.actionSuccess.set('');
      this.selectedDepartment.set(current);
    }
  }

  closeDepartment(): void {
    if (this.saving()) {
      return;
    }

    this.cancelAction();
    this.selectedDepartment.set(null);
  }

  canManage(): boolean {
    const profile = this.auth.profile();

    return !!profile &&
      profile.role === 'HRManager' &&
      profile.isActive &&
      profile.emailConfirmed;
  }

  canModify(department: DepartmentResponse): boolean {
    return this.canManage() &&
      !department.isArchived &&
      typeof department.rowVersion === 'string' &&
      department.rowVersion.length > 0 &&
      department.rowVersion.length <= 24;
  }

  private readyForAction(): boolean {
    return this.canManage() &&
      !this.loading() &&
      !this.saving() &&
      !this.refreshRequired() &&
      !this.error();
  }

  beginCreate(): void {
    if (!this.readyForAction()) {
      return;
    }

    this.selectedDepartment.set(null);
    this.resetActionFields();
    this.actionSuccess.set('');
    this.action.set('create');
  }

  beginEdit(): void {
    const current = this.selectedDepartment();

    if (
      !this.readyForAction() ||
      !current ||
      !this.canModify(current)
    ) {
      return;
    }

    this.resetActionFields();
    this.actionSuccess.set('');
    this.name = current.name;
    this.description = current.description ?? '';
    this.action.set('edit');
  }

  beginArchive(): void {
    const current = this.selectedDepartment();

    if (
      !this.readyForAction() ||
      !current ||
      !this.canModify(current)
    ) {
      return;
    }

    this.resetActionFields();
    this.actionSuccess.set('');
    this.action.set('archive');
  }

  cancelAction(): void {
    if (this.saving()) {
      return;
    }

    this.action.set(null);
    this.resetActionFields();
  }

  submitAction(): void {
    const action = this.action();
    const current = this.selectedDepartment();

    if (!action || !this.readyForAction()) {
      return;
    }

    this.actionError.set('');
    this.actionSuccess.set('');

    const name = this.name.trim();
    const description = this.description.trim() || null;
    const reason = this.reason.trim();

    let request: Observable<DepartmentOperationResponse>;

    if (action === 'archive') {
      if (
        !current ||
        !this.canModify(current) ||
        !current.rowVersion
      ) {
        return;
      }

      if (reason.length < 3 || this.reason.length > 500) {
        this.actionError.set(
          'Enter an archive reason of 3–500 characters.',
        );
        return;
      }

      request = this.api.archiveDepartment(
        current.departmentId,
        {
          reason,
          rowVersion: current.rowVersion,
        },
      );
    } else {
      if (
        name.length < 2 ||
        this.name.length > 150 ||
        this.description.length > 500
      ) {
        this.actionError.set(
          'Enter a valid department name and description.',
        );
        return;
      }

      if (action === 'create') {
        request = this.api.createDepartment({
          name,
          description,
        });
      } else {
        if (
          !current ||
          !this.canModify(current) ||
          !current.rowVersion
        ) {
          return;
        }

        const body: UpdateDepartmentRequest = {
          rowVersion: current.rowVersion,
        };

        if (name !== current.name) {
          body.name = name;
        }

        if (description !== current.description) {
          if (description === null) {
            body.clearDescription = true;
          } else {
            body.description = description;
          }
        }

        if (Object.keys(body).length === 1) {
          this.actionError.set('No changes to save.');
          return;
        }

        request = this.api.updateDepartment(
          current.departmentId,
          body,
        );
      }
    }

    this.saving.set(true);

    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: response => {
        const updated = response?.department;

        if (
          response?.success !== true ||
          !updated ||
          !this.validDepartment(updated) ||
          !updated.rowVersion ||
          (
            action !== 'create' &&
            updated.departmentId !== current?.departmentId
          ) ||
          (
            action === 'archive' &&
            !updated.isArchived
          ) ||
          (
            action !== 'archive' &&
            (
              updated.isArchived ||
              updated.name !== name ||
              updated.description !== description
            )
          )
        ) {
          this.failWrite(
            'The result could not be confirmed. Refresh departments.',
          );
          return;
        }

        this.action.set(null);
        this.resetActionFields();
        this.refreshRequired.set(false);

        this.actionSuccess.set(
          action === 'create'
            ? 'Department created successfully.'
            : action === 'edit'
              ? 'Department updated successfully.'
              : 'Department archived successfully.',
        );

        this.saving.set(false);
        this.fetchPage(1);
      },
      error: error => {
        this.failWrite(this.writeErrorMessage(error));
      },
    });
  }

  private resetActionFields(): void {
    this.name = '';
    this.description = '';
    this.reason = '';
    this.actionError.set('');
  }

  private failWrite(message: string): void {
    this.action.set(null);
    this.resetActionFields();
    this.refreshRequired.set(true);
    this.actionError.set(message);
  }

  private writeErrorMessage(error: unknown): string {
    if (!(error instanceof HttpErrorResponse)) {
      return 'Unable to confirm the operation. Refresh before retrying.';
    }

    const code = error.error?.code;

    if (error.status === 409) {
      switch (code) {
        case 'duplicate_department':
          return 'A department with this name already exists.';
        case 'concurrency_conflict':
          return 'The department has changed. Refresh before editing.';
        case 'archived':
        case 'already_archived':
          return 'This department has already been archived.';
        case 'active_employee_references':
          return 'Cannot archive: active employees reference this department.';
        case 'open_vacancy_references':
          return 'Cannot archive: open vacancies reference this department.';
        case 'pending_application_references':
          return 'Cannot archive: pending applications reference this department.';
        default:
          return 'The operation conflicts with current department data.';
      }
    }

    switch (error.status) {
      case 400:
        return 'The supplied department information is invalid.';
      case 401:
        return 'Your session has expired. Please sign in again.';
      case 403:
        return 'You do not have permission to modify departments.';
      case 404:
        return 'The department is no longer available.';
      case 429:
        return 'Too many requests. Please try again shortly.';
      default:
        return 'Unable to confirm the operation. Refresh before retrying.';
    }
  }

  private fetchPage(page: number): void {
    if (this.loading() || this.saving()) {
      return;
    }

    this.cancelAction();
    this.loading.set(true);
    this.error.set('');
    this.departments.set([]);
    this.selectedDepartment.set(null);
    this.totalCount.set(0);
    this.page.set(page);

    this.api.getDepartments({
      search: this.appliedSearch,
      includeArchived: this.appliedIncludeArchived,
      page,
      pageSize: this.pageSize,
    })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: response => {
          if (
            !response ||
            !Array.isArray(response.items) ||
            !Number.isInteger(response.totalCount) ||
            response.totalCount < 0 ||
            response.page !== page ||
            response.pageSize !== this.pageSize ||
            !response.items.every(
              item => this.validDepartment(item),
            )
          ) {
            this.error.set(
              'Invalid department list response.',
            );
            return;
          }

          this.departments.set(response.items);
          this.totalCount.set(response.totalCount);
          this.refreshRequired.set(false);
        },
        error: error => {
          this.error.set(this.errorMessage(error));
        },
      });
  }

  private validDepartment(
    value: DepartmentResponse,
  ): boolean {
    return !!value &&
      typeof value.departmentId === 'string' &&
      value.departmentId.length > 0 &&
      typeof value.name === 'string' &&
      value.name.trim().length > 0 &&
      (
        value.description === null ||
        typeof value.description === 'string'
      ) &&
      typeof value.isArchived === 'boolean' &&
      (
        value.rowVersion === null ||
        (
          typeof value.rowVersion === 'string' &&
          value.rowVersion.length > 0 &&
          value.rowVersion.length <= 24
        )
      ) &&
      (
        value.createdAtUtc === null ||
        (
          typeof value.createdAtUtc === 'string' &&
          Number.isFinite(Date.parse(value.createdAtUtc))
        )
      ) &&
      (
        value.updatedAtUtc === null ||
        (
          typeof value.updatedAtUtc === 'string' &&
          Number.isFinite(Date.parse(value.updatedAtUtc))
        )
      ) &&
      (
        value.archivedAtUtc === null ||
        (
          typeof value.archivedAtUtc === 'string' &&
          Number.isFinite(Date.parse(value.archivedAtUtc))
        )
      );
  }

  private errorMessage(error: unknown): string {
    const status =
      error instanceof HttpErrorResponse
        ? error.status
        : 0;

    switch (status) {
      case 0:
        return 'Unable to connect. Please check your connection.';
      case 400:
        return 'The supplied search filters are invalid.';
      case 401:
        return 'Your session has expired. Please sign in again.';
      case 403:
        return 'You do not have permission to view departments.';
      case 429:
        return 'Too many requests. Please try again shortly.';
      default:
        return 'Unable to load departments. Please try again.';
    }
  }
}
