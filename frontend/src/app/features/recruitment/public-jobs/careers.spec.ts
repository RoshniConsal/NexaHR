import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';

import { Careers } from './careers';
import { PublicJobsService } from './public-jobs.service';

const job = {
  jobId: '11111111-1111-4111-8111-111111111111',
  vacancyRevisionId: '22222222-2222-4222-8222-222222222222',
  title: 'Test Engineer',
  departmentName: 'Engineering',
  employmentType: 'FullTime',
  location: 'Jaffna',
  workMode: 'Hybrid',
  openings: 2,
  closingDate: '2027-01-15',
  publishedAtUtc: '2026-12-01T10:00:00Z',
};

describe('Careers', () => {
  let fixture: ComponentFixture<Careers>;

  const list = vi.fn();

  beforeEach(async () => {
    list.mockReset();

    list.mockReturnValue(
      of({
        page: 1,
        pageSize: 20,
        totalCount: 1,
        items: [job],
      }),
    );

    await TestBed.configureTestingModule({
      imports: [Careers],
      providers: [
        provideRouter([]),
        {
          provide: PublicJobsService,
          useValue: { list },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(Careers);
  });

  it('renders the returned job record', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Test Engineer');

    expect(fixture.nativeElement.textContent).toContain('Engineering');

    expect(list).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
    });
  });

  it('applies filters and resets pagination', () => {
    fixture.detectChanges();

    const component = fixture.componentInstance;

    component.search = '  Engineer  ';
    component.employmentType = 'FullTime';
    component.workMode = 'Hybrid';

    component.applyFilters();

    expect(list).toHaveBeenLastCalledWith({
      search: 'Engineer',
      employmentType: 'FullTime',
      workMode: 'Hybrid',
      page: 1,
      pageSize: 20,
    });
  });

  it('clears all active filters', () => {
    fixture.detectChanges();

    const component = fixture.componentInstance;

    component.search = 'Engineer';
    component.employmentType = 'Contract';
    component.workMode = 'Remote';

    component.applyFilters();
    component.clearFilters();

    expect(component.search).toBe('');
    expect(component.employmentType).toBe('');
    expect(component.workMode).toBe('');

    expect(list).toHaveBeenLastCalledWith({
      page: 1,
      pageSize: 20,
    });
  });

  it('shows an empty state for zero jobs', () => {
    list.mockReturnValue(
      of({
        page: 1,
        pageSize: 20,
        totalCount: 0,
        items: [],
      }),
    );

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No opportunities found');
  });

  it('shows an error and supports retry', () => {
    list.mockReturnValue(throwError(() => new Error('Unavailable')));

    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Unable to load jobs');

    list.mockReturnValue(
      of({
        page: 1,
        pageSize: 20,
        totalCount: 1,
        items: [job],
      }),
    );

    fixture.componentInstance.retry();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Test Engineer');
  });

  it('requests the next server-side page', () => {
    list.mockReturnValue(
      of({
        page: 1,
        pageSize: 20,
        totalCount: 21,
        items: [job],
      }),
    );

    fixture.detectChanges();

    list.mockReturnValue(
      of({
        page: 2,
        pageSize: 20,
        totalCount: 21,
        items: [job],
      }),
    );

    fixture.componentInstance.nextPage();

    expect(list).toHaveBeenLastCalledWith({
      page: 2,
      pageSize: 20,
    });

    expect(fixture.componentInstance.page()).toBe(2);
  });

  it('preserves the exact closing date in job cards', () => {
    fixture.detectChanges();

    const dates = Array.from(
      fixture.nativeElement.querySelectorAll('.closing-date time'),
    ) as HTMLElement[];

    expect(dates.length).toBeGreaterThan(0);

    for (const date of dates) {
      const raw = date.getAttribute('datetime');

      expect(raw).toMatch(/^\d{4}-\d{2}-\d{2}$/);

      const expected = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(raw + 'T00:00:00Z'));

      expect(date.textContent?.trim()).toBe(expected);
    }
  });
});
