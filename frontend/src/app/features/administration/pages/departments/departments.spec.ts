import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AuthService } from '../../../../core/auth/auth.service';
import type { UserProfile } from '../../../../core/auth/auth.models';

import { Departments } from './departments';

import {
  DepartmentsApiService,
} from '../../services/departments-api.service';

import type {
  DepartmentResponse,
  DepartmentListResponse,
  DepartmentOperationResponse,
} from '../../models/departments.models';

describe('Departments', () => {
  const department: DepartmentResponse = {
    departmentId: '11111111-1111-4111-8111-111111111111',
    name: 'Engineering',
    description: 'Software development',
    isArchived: false,
    createdAtUtc: '2026-11-20T08:00:00Z',
    updatedAtUtc: null,
    archivedAtUtc: null,
    rowVersion: 'AAAAAAAAAAE=',
  };

  const hrProfile: UserProfile = {
    userId: '22222222-2222-4222-8222-222222222222',
    fullName: 'Test HR Manager',
    email: 'hr@example.test',
    phoneNumber: null,
    role: 'HRManager',
    emailConfirmed: true,
    isActive: true,
  };

  const profile = signal<UserProfile | null>(hrProfile);

  const list = (
    items: DepartmentResponse[] = [department],
    page = 1,
    totalCount = items.length,
  ): DepartmentListResponse => ({
    items,
    page,
    pageSize: 20,
    totalCount,
  });

  const result = (
    value: DepartmentResponse,
  ): DepartmentOperationResponse => ({
    success: true,
    code: 'success',
    message: 'Completed.',
    department: value,
  });

  const api = {
    getDepartments: vi.fn(),
    createDepartment: vi.fn(),
    updateDepartment: vi.fn(),
    archiveDepartment: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    profile.set(hrProfile);

    api.getDepartments.mockReturnValue(of(list()));

    api.createDepartment.mockReturnValue(of(result({
      ...department,
      departmentId: '33333333-3333-4333-8333-333333333333',
      name: 'Finance',
      description: null,
    })));

    api.updateDepartment.mockReturnValue(of(result({
      ...department,
      name: 'Technology',
      rowVersion: 'AAAAAAAAAAI=',
    })));

    api.archiveDepartment.mockReturnValue(of(result({
      ...department,
      isArchived: true,
      archivedAtUtc: '2026-12-02T08:00:00Z',
      rowVersion: 'AAAAAAAAAAI=',
    })));

    await TestBed.configureTestingModule({
      imports: [Departments],
      providers: [
        {
          provide: DepartmentsApiService,
          useValue: api,
        },
        {
          provide: AuthService,
          useValue: { profile },
        },
      ],
    }).compileComponents();
  });

  function create(): Departments {
    const fixture = TestBed.createComponent(Departments);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  function select(component: Departments): void {
    component.openDepartment(department);
  }

  function prepareCreate(component: Departments): void {
    component.beginCreate();
    component.name = 'Finance';
  }

  function prepareEdit(component: Departments): void {
    select(component);
    component.beginEdit();
    component.name = 'Technology';
  }

  function prepareArchive(component: Departments): void {
    select(component);
    component.beginArchive();
    component.reason = 'Department restructuring';
  }

  it('creates the department component', () => {
    expect(create()).toBeTruthy();
  });

  it('loads the first page with default filters', () => {
    const component = create();

    expect(api.getDepartments).toHaveBeenCalledWith({
      search: '',
      includeArchived: false,
      page: 1,
      pageSize: 20,
    });

    expect(component.departments()).toEqual([department]);
    expect(component.totalCount()).toBe(1);
    expect(component.loading()).toBe(false);
  });

  it('renders the department name', () => {
    const fixture = TestBed.createComponent(Departments);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent)
      .toContain('Engineering');
  });

  it('applies trimmed search and archived filters', () => {
    const component = create();

    component.search = ' Engineering ';
    component.includeArchived = true;
    component.load();

    expect(api.getDepartments).toHaveBeenLastCalledWith({
      search: 'Engineering',
      includeArchived: true,
      page: 1,
      pageSize: 20,
    });
  });

  it('rejects search longer than 150 characters', () => {
    const component = create();

    component.search = 'x'.repeat(151);
    component.load();

    expect(api.getDepartments).toHaveBeenCalledTimes(1);
    expect(component.error()).toContain('150');
  });

  it('clears search and archived filters', () => {
    const component = create();

    component.search = 'Engineering';
    component.includeArchived = true;
    component.clearFilters();

    expect(component.search).toBe('');
    expect(component.includeArchived).toBe(false);
  });

  it('supports server-side pagination', () => {
    api.getDepartments.mockReturnValue(of(list(
      [department], 1, 45,
    )));

    const component = create();

    expect(component.totalPages()).toBe(3);

    api.getDepartments.mockReturnValue(of(list(
      [department], 2, 45,
    )));

    component.goToPage(2);

    expect(component.page()).toBe(2);

    expect(api.getDepartments).toHaveBeenLastCalledWith({
      search: '',
      includeArchived: false,
      page: 2,
      pageSize: 20,
    });
  });

  it('rejects invalid page numbers', () => {
    const component = create();

    component.goToPage(0);
    component.goToPage(2);
    component.goToPage(1.5);

    expect(api.getDepartments).toHaveBeenCalledTimes(1);
  });

  it('renders an empty directory', () => {
    api.getDepartments.mockReturnValue(of(list([])));

    const fixture = TestBed.createComponent(Departments);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent)
      .toContain('No departments found');
  });

  it('handles network failure and retry', () => {
    api.getDepartments.mockReturnValue(throwError(
      () => new HttpErrorResponse({ status: 0 }),
    ));

    const component = create();

    expect(component.error()).toContain('Unable to connect');

    api.getDepartments.mockReturnValue(of(list()));
    component.retry();

    expect(component.error()).toBe('');
    expect(component.departments()).toEqual([department]);
  });

  it('handles forbidden directory access', () => {
    api.getDepartments.mockReturnValue(throwError(
      () => new HttpErrorResponse({ status: 403 }),
    ));

    expect(create().error()).toContain('permission');
  });

  it('rejects an invalid list response', () => {
    api.getDepartments.mockReturnValue(of({
      ...list(),
      totalCount: -1,
    }));

    expect(create().error()).toContain('Invalid');
  });

  it('rejects a mismatched response page', () => {
    api.getDepartments.mockReturnValue(of(list(
      [department], 2,
    )));

    expect(create().error()).toContain('Invalid');
  });

  it('rejects malformed department records', () => {
    api.getDepartments.mockReturnValue(of(list([{
      ...department,
      name: '',
    }])));

    expect(create().error()).toContain('Invalid');
  });

  it('opens and closes department details', () => {
    const component = create();

    select(component);
    expect(component.selectedDepartment()).toEqual(department);

    component.closeDepartment();
    expect(component.selectedDepartment()).toBeNull();
  });

  it('does not open a record absent from the directory', () => {
    const component = create();

    component.openDepartment({
      ...department,
      departmentId: 'unknown',
    });

    expect(component.selectedDepartment()).toBeNull();
  });

  it('allows an active confirmed HR Manager to manage departments', () => {
    expect(create().canManage()).toBe(true);
  });

  it.each([
    'CEO',
    'Employee',
    'Candidate',
  ] as const)('blocks writes for %s', role => {
    profile.set({ ...hrProfile, role });

    const component = create();

    component.beginCreate();
    component.submitAction();

    expect(component.canManage()).toBe(false);
    expect(api.createDepartment).not.toHaveBeenCalled();
  });

  it('blocks inactive HR Manager writes', () => {
    profile.set({ ...hrProfile, isActive: false });

    expect(create().canManage()).toBe(false);
  });

  it('blocks unverified HR Manager writes', () => {
    profile.set({ ...hrProfile, emailConfirmed: false });

    expect(create().canManage()).toBe(false);
  });

  it('blocks writes without an authenticated profile', () => {
    profile.set(null);

    expect(create().canManage()).toBe(false);
  });

  it('blocks modification of archived departments', () => {
    const component = create();

    expect(component.canModify({
      ...department,
      isArchived: true,
    })).toBe(false);
  });

  it('blocks modification without a row version', () => {
    const component = create();

    expect(component.canModify({
      ...department,
      rowVersion: null,
    })).toBe(false);
  });

  it('creates a department using the exact request fields', () => {
    const component = create();

    prepareCreate(component);
    component.name = ' Finance ';
    component.submitAction();

    expect(api.createDepartment).toHaveBeenCalledWith({
      name: 'Finance',
      description: null,
    });

    expect(component.actionSuccess())
      .toContain('created successfully');

    expect(component.action()).toBeNull();
    expect(api.getDepartments).toHaveBeenCalledTimes(2);
  });

  it('rejects a department name shorter than two characters', () => {
    const component = create();

    prepareCreate(component);
    component.name = 'A';
    component.submitAction();

    expect(api.createDepartment).not.toHaveBeenCalled();
    expect(component.actionError()).toContain('valid');
  });

  it('rejects a department name longer than 150 characters', () => {
    const component = create();

    prepareCreate(component);
    component.name = 'x'.repeat(151);
    component.submitAction();

    expect(api.createDepartment).not.toHaveBeenCalled();
  });

  it('rejects a description longer than 500 characters', () => {
    const component = create();

    prepareCreate(component);
    component.description = 'x'.repeat(501);
    component.submitAction();

    expect(api.createDepartment).not.toHaveBeenCalled();
  });

  it('cancels an unsaved action', () => {
    const component = create();

    prepareCreate(component);
    component.cancelAction();

    expect(component.action()).toBeNull();
    expect(component.name).toBe('');
    expect(api.createDepartment).not.toHaveBeenCalled();
  });

  it('updates only changed fields with the current row version', () => {
    const component = create();

    prepareEdit(component);
    component.submitAction();

    expect(api.updateDepartment).toHaveBeenCalledWith(
      department.departmentId,
      {
        name: 'Technology',
        rowVersion: department.rowVersion,
      },
    );

    expect(component.actionSuccess())
      .toContain('updated successfully');
  });

  it('rejects an update without changes', () => {
    const component = create();

    select(component);
    component.beginEdit();
    component.submitAction();

    expect(api.updateDepartment).not.toHaveBeenCalled();
    expect(component.actionError()).toContain('No changes');
  });

  it('clears the description explicitly', () => {
    api.updateDepartment.mockReturnValue(of(result({
      ...department,
      description: null,
      rowVersion: 'AAAAAAAAAAI=',
    })));

    const component = create();

    select(component);
    component.beginEdit();
    component.description = '';
    component.submitAction();

    expect(api.updateDepartment).toHaveBeenCalledWith(
      department.departmentId,
      {
        clearDescription: true,
        rowVersion: department.rowVersion,
      },
    );
  });

  it('archives using the selected ID, reason and row version', () => {
    const component = create();

    prepareArchive(component);
    component.submitAction();

    expect(api.archiveDepartment).toHaveBeenCalledWith(
      department.departmentId,
      {
        reason: 'Department restructuring',
        rowVersion: department.rowVersion,
      },
    );

    expect(component.actionSuccess())
      .toContain('archived successfully');
  });

  it('requires a meaningful archive reason', () => {
    const component = create();

    prepareArchive(component);
    component.reason = '  A ';
    component.submitAction();

    expect(api.archiveDepartment).not.toHaveBeenCalled();
    expect(component.actionError()).toContain('3–500');
  });

  it('rejects an archive reason longer than 500 characters', () => {
    const component = create();

    prepareArchive(component);
    component.reason = 'x'.repeat(501);
    component.submitAction();

    expect(api.archiveDepartment).not.toHaveBeenCalled();
  });

  it('prevents duplicate submissions while saving', () => {
    const pending = new Subject<DepartmentOperationResponse>();

    api.createDepartment.mockReturnValue(pending);

    const component = create();

    prepareCreate(component);
    component.submitAction();
    component.submitAction();

    expect(component.saving()).toBe(true);
    expect(api.createDepartment).toHaveBeenCalledTimes(1);

    pending.next(result({
      ...department,
      name: 'Finance',
      description: null,
    }));

    pending.complete();

    expect(component.saving()).toBe(false);
  });

  it('rechecks permissions before submitting', () => {
    const component = create();

    prepareCreate(component);

    profile.set({ ...hrProfile, role: 'Employee' });

    component.submitAction();

    expect(api.createDepartment).not.toHaveBeenCalled();
  });

  it('requires refresh after a concurrency conflict', () => {
    api.updateDepartment.mockReturnValue(throwError(
      () => new HttpErrorResponse({
        status: 409,
        error: { code: 'concurrency_conflict' },
      }),
    ));

    const component = create();

    prepareEdit(component);
    component.submitAction();

    expect(component.refreshRequired()).toBe(true);
    expect(component.actionError()).toContain('changed');
    expect(component.actionSuccess()).toBe('');

    component.beginEdit();
    expect(component.action()).toBeNull();

    component.retry();
    expect(component.refreshRequired()).toBe(false);
  });

  it('handles duplicate department names', () => {
    api.createDepartment.mockReturnValue(throwError(
      () => new HttpErrorResponse({
        status: 409,
        error: { code: 'duplicate_department' },
      }),
    ));

    const component = create();

    prepareCreate(component);
    component.submitAction();

    expect(component.actionError()).toContain('already exists');
    expect(component.actionSuccess()).toBe('');
  });

  it.each([
    ['active_employee_references', 'active employees'],
    ['open_vacancy_references', 'open vacancies'],
    ['pending_application_references', 'pending applications'],
  ])('handles archive restriction %s', (code, message) => {
    api.archiveDepartment.mockReturnValue(throwError(
      () => new HttpErrorResponse({
        status: 409,
        error: { code },
      }),
    ));

    const component = create();

    prepareArchive(component);
    component.submitAction();

    expect(component.actionError()).toContain(message);
    expect(component.refreshRequired()).toBe(true);
    expect(component.actionSuccess()).toBe('');
  });

  it('rejects a mismatched update response ID', () => {
    api.updateDepartment.mockReturnValue(of(result({
      ...department,
      departmentId: 'wrong-id',
      name: 'Technology',
    })));

    const component = create();

    prepareEdit(component);
    component.submitAction();

    expect(component.refreshRequired()).toBe(true);
    expect(component.actionSuccess()).toBe('');
  });

  it('does not report success for an unconfirmed archive', () => {
    api.archiveDepartment.mockReturnValue(of(result(department)));

    const component = create();

    prepareArchive(component);
    component.submitAction();

    expect(component.refreshRequired()).toBe(true);
    expect(component.actionSuccess()).toBe('');
  });

  it('does not report success for a failed operation response', () => {
    api.createDepartment.mockReturnValue(of({
      success: false,
      code: 'validation_error',
      message: 'Failed.',
      department: null,
    }));

    const component = create();

    prepareCreate(component);
    component.submitAction();

    expect(component.refreshRequired()).toBe(true);
    expect(component.actionSuccess()).toBe('');
  });

  it('requires refresh after an uncertain network write', () => {
    api.createDepartment.mockReturnValue(throwError(
      () => new HttpErrorResponse({ status: 0 }),
    ));

    const component = create();

    prepareCreate(component);
    component.submitAction();

    expect(component.refreshRequired()).toBe(true);
    expect(component.actionSuccess()).toBe('');
    expect(component.saving()).toBe(false);
  });
});
