import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeApiService } from './employee-api.service';
import { EmployeeDepartment, EmployeeDetailsResponse, UpdateEmployeeRequest } from './employee.models';
import { employeeDepartments, employeeError, employeeTime } from './employee-view';

@Component({
  selector: 'app-employee-mutations',
  imports: [ReactiveFormsModule],
  templateUrl: './employee-mutations.html',
  styleUrl: './employee-screens.scss',
})
export class EmployeeMutations {
  private readonly api = inject(EmployeeApiService);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly forms = inject(FormBuilder).nonNullable;

  private readonly injector = inject(Injector);
  private readonly departmentField = viewChild<ElementRef<HTMLSelectElement>>('departmentField');

  readonly employee = input.required<EmployeeDetailsResponse>();
  readonly updated = output<string>();
  readonly reload = output<void>();
  readonly employmentTypes = ['FullTime', 'PartTime', 'Contract', 'Internship', 'Temporary'];
  readonly departments = signal<readonly EmployeeDepartment[]>([]);
  readonly currentDepartmentAvailable = computed(() => this.departments().some(
    (department) => department.departmentId === this.employee().departmentId,
  ));
  readonly departmentState = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  readonly editing = signal(false);
  readonly submitting = signal(false);
  readonly requesting = signal(false);
  readonly conflict = signal(false);
  readonly editError = signal('');
  readonly emailError = signal('');
  readonly expiry = signal<string | null>(null);
  readonly timestamp = employeeTime;

  readonly employment = this.forms.group({
    departmentId: ['', Validators.required],
    designation: ['', [Validators.required, Validators.maxLength(200)]],
    employmentType: ['', Validators.required],
    reason: ['', [Validators.required, Validators.maxLength(1000)]],
    confirmed: [false, Validators.requiredTrue],
  });

  readonly email = this.forms.group({
    workEmail: ['', [Validators.required, Validators.maxLength(256)]],
    confirmed: [false, Validators.requiredTrue],
  });

  startEdit(): void {
    if (!this.canWrite()) return;
    const { departmentId, designation, employmentType } = this.employee();
    this.employment.reset({ departmentId, designation, employmentType, reason: '', confirmed: false });
    this.editError.set('');
    this.editing.set(true);
    this.loadDepartments();
  }

  loadDepartments(): void {
    if (!this.canWrite() || this.departmentState() === 'loading') return;
    this.departmentState.set('loading');
    employeeDepartments(this.http).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (departments) => {
        this.departments.set(departments.filter((department) => !department.isArchived));
        this.departmentState.set('ready');
        afterNextRender(() => {
          if (this.editing()) this.departmentField()?.nativeElement.focus();
        }, { injector: this.injector });
      },
      error: () => this.departmentState.set('error'),
    });
  }

  save(): void {
    if (!this.canWrite() || !this.editing() || this.submitting() || this.requesting() || this.conflict() ||
        this.departmentState() !== 'ready') return;
    const employee = this.employee();
    const fields = this.employment.getRawValue();
    const designation = fields.designation.trim();
    const reason = fields.reason.trim();
    if (this.employment.invalid || !designation || !reason || !employee.rowVersion ||
        !this.departments().some((department) => department.departmentId === fields.departmentId) ||
        (fields.employmentType !== employee.employmentType && !this.employmentTypes.includes(fields.employmentType))) {
      this.editError.set('Select an active department, enter a designation and reason, and confirm the update.');
      return;
    }
    const request: UpdateEmployeeRequest = { reason, rowVersion: employee.rowVersion };
    if (fields.departmentId !== employee.departmentId) request.departmentId = fields.departmentId;
    if (designation !== employee.designation) request.designation = designation;
    if (fields.employmentType !== employee.employmentType) request.employmentType = fields.employmentType;
    if (Object.keys(request).length === 2) {
      this.editError.set('Change at least one employment field.');
      return;
    }
    this.editError.set('');
    this.submitting.set(true);
    this.api.update(employee.id, request).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.submitting.set(false)),
    ).subscribe({
      next: (response) => {
        if (response?.success && response.data?.id === employee.id) this.updated.emit(employee.id);
        else this.handleEditError(response?.code);
      },
      error: (error: unknown) => this.handleEditError(error),
    });
  }

  requestEmail(): void {
    if (!this.canWrite() || this.requesting() || this.submitting()) return;
    const workEmail = this.email.controls.workEmail.value.trim();
    if (this.email.invalid || Validators.email(this.forms.control(workEmail))) {
      this.emailError.set('Enter a valid work email address and confirm the request.');
      return;
    }
    const employee = this.employee();
    if (employee.workEmailVerifiedAtUtc && employee.workEmail?.toUpperCase() === workEmail.toUpperCase()) {
      this.emailError.set('This work email is already verified. Enter a different address.');
      return;
    }
    this.emailError.set('');
    this.expiry.set(null);
    this.requesting.set(true);
    this.api.requestWorkEmailVerification(employee.id, { workEmail }).pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.requesting.set(false)),
    ).subscribe({
      next: (response) => {
        if (response?.success && response.data?.expiresAtUtc) {
          this.expiry.set(response.data.expiresAtUtc);
          this.email.reset();
        } else this.emailError.set(this.failure(response?.code, true));
      },
      error: (error: unknown) => this.emailError.set(this.failure(error, true)),
    });
  }

  private canWrite(): boolean {
    return this.auth.profile()?.role === 'HRManager' && this.employee().isActive;
  }

  private handleEditError(error: unknown): void {
    const status = error instanceof HttpErrorResponse ? error.status : error;
    if (status === 409 || status === 'Conflict') this.conflict.set(true);
    this.editError.set(this.failure(error));
  }

  private failure(error: unknown, email = false): string {
    const status = error instanceof HttpErrorResponse ? error.status : error;
    switch (status) {
      case 400:
      case 'ValidationError':
        return email ? 'Check the work email and ensure the employee is eligible for verification.'
          : 'Check the employment fields and select an active department.';
      case 409:
      case 'Conflict':
        return email ? 'The address may already be in use or the employee record may have changed.'
          : 'The employee record changed or is no longer eligible. Reload details before submitting again.';
      case 429:
        return 'Too many requests. Wait before trying again.';
      case 0:
      case 401:
      case 403:
      case 404:
      case 'Forbidden':
      case 'NotFound':
        return employeeError(status);
      default:
        return email ? 'The verification request could not be confirmed. Check the employee details before requesting again.'
          : 'The update could not be confirmed. Reload employee details to check whether it was saved.';
    }
  }
}
