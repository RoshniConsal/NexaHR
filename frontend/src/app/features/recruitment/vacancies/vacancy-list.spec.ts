import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthService } from '../../../core/auth/auth.service';
import type { AppRole } from '../../../core/auth/auth.models';
import type { PagedResponse, VacancyListItem } from './vacancy.models';
import { VacancyList } from './vacancy-list';
import { VacancyService } from './vacancy.service';

describe('VacancyList', () => {
  let fixture: ComponentFixture<VacancyList>;

  const profile = signal<{ role: AppRole }>({
    role: 'HRManager',
  });

  const item: VacancyListItem = {
    vacancyId: '11111111-1111-4111-8111-111111111111',
    vacancyRevisionId: '22222222-2222-4222-8222-222222222222',
    revision: 1,
    departmentId: '33333333-3333-4333-8333-333333333333',
    departmentName: 'Engineering',
    title: 'Software Engineer',
    status: 'Published',
    employmentType: 'FullTime',
    location: 'Jaffna',
    workMode: 'Hybrid',
    openings: 2,
    closingDate: '2027-01-15',
    createdAtUtc: '2026-12-02T00:00:00Z',
    updatedAtUtc: null,
    submittedAtUtc: null,
    publishedAtUtc: null,
    rowVersion: 'AAAAAAAAAAE=',
  };

  const response: PagedResponse<VacancyListItem> = {
    items: [item],
    page: 1,
    pageSize: 20,
    totalCount: 1,
  };

  const api = {
    list: vi.fn(),
  };

  function render(role: AppRole = 'HRManager') {
    profile.set({ role });
    fixture = TestBed.createComponent(VacancyList);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  beforeEach(() => {
    api.list.mockReset();
    api.list.mockReturnValue(of(response));

    TestBed.configureTestingModule({
      imports: [VacancyList],
      providers: [
        provideRouter([]),
        { provide: VacancyService, useValue: api },
        { provide: AuthService, useValue: { profile } },
      ],
    });
  });

  it('loads vacancies for HR Manager', () => {
    render();

    expect(api.list).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
    });

    expect(fixture.nativeElement.textContent).toContain('Vacancy management');

    expect(fixture.nativeElement.textContent).toContain('Software Engineer');
  });

  it('defaults CEO to pending approvals', () => {
    render('CEO');

    expect(api.list).toHaveBeenCalledWith({
      status: 'PendingApproval',
      page: 1,
      pageSize: 20,
    });

    expect(fixture.nativeElement.textContent).toContain('Vacancy approvals');
  });

  it('renders department and vacancy status', () => {
    render();

    expect(fixture.nativeElement.textContent).toContain('Engineering');

    expect(fixture.nativeElement.querySelector('[data-status="Published"]')).not.toBeNull();
  });

  it('preserves the closing date without timezone shifts', () => {
    render();

    const date = fixture.nativeElement.querySelector('time[datetime="2027-01-15"]');

    expect(date.textContent.trim()).toBe('15 Jan 2027');
  });

  it('applies search and status filters', () => {
    const component = render();

    component.search = ' Engineer ';
    component.status = 'Draft';
    component.applyFilters();

    expect(api.list).toHaveBeenLastCalledWith({
      search: 'Engineer',
      status: 'Draft',
      page: 1,
      pageSize: 20,
    });
  });

  it('clears active filters', () => {
    const component = render('CEO');

    component.search = 'Engineer';
    component.clearFilters();

    expect(component.search).toBe('');
    expect(component.status).toBe('');

    expect(api.list).toHaveBeenLastCalledWith({
      search: undefined,
      status: undefined,
      page: 1,
      pageSize: 20,
    });
  });

  it('renders a loading state', () => {
    const pending = new Subject<PagedResponse<VacancyListItem>>();

    api.list.mockReturnValue(pending);

    render();

    expect(fixture.nativeElement.textContent).toContain('Loading vacancies');

    pending.next(response);
    pending.complete();

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Software Engineer');
  });

  it('renders an empty state', () => {
    api.list.mockReturnValue(of({ ...response, items: [], totalCount: 0 }));

    render();

    expect(fixture.nativeElement.textContent).toContain('No vacancies found');
  });

  it('renders forbidden access errors', () => {
    api.list.mockReturnValue(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 403,
          }),
      ),
    );

    render();

    expect(fixture.nativeElement.textContent).toContain('You do not have permission');
  });

  it('retries a failed request', () => {
    api.list.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 503,
          }),
      ),
    );

    const component = render();

    expect(component.error()).not.toBe('');

    component.retry();
    fixture.detectChanges();

    expect(component.error()).toBe('');
    expect(component.vacancies()).toEqual([item]);
  });

  it('supports valid pagination', () => {
    api.list.mockReturnValue(of({ ...response, totalCount: 45 }));

    const component = render();

    expect(component.totalPages()).toBe(3);

    api.list.mockReturnValue(of({ ...response, page: 2, totalCount: 45 }));

    component.changePage(2);

    expect(api.list).toHaveBeenLastCalledWith({
      page: 2,
      pageSize: 20,
    });

    expect(component.page()).toBe(2);
  });

  it('rejects invalid page numbers', () => {
    const component = render();

    component.changePage(0);
    component.changePage(2);

    expect(api.list).toHaveBeenCalledTimes(1);
  });

  it('ignores responses from superseded requests', () => {
    const first = new Subject<PagedResponse<VacancyListItem>>();

    api.list.mockReturnValueOnce(first);

    const component = render();

    component.search = 'New search';
    component.applyFilters();

    first.next({
      ...response,
      items: [],
      totalCount: 0,
    });

    expect(component.vacancies()).toEqual([item]);
  });
});
