import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { VacancyCreate, parseSkills } from './vacancy-create';
import { VacancyService } from './vacancy.service';
import { TEST_DEPARTMENT, TEST_VACANCY } from './vacancy-test-data';

describe('VacancyCreate and Edit', () => {
  const api = {
    listDepartments: vi.fn(),
    getDetails: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  };

  const route = {
    snapshot: {
      paramMap: convertToParamMap({}),
    },
  };

  function render(edit = false) {
    route.snapshot.paramMap = convertToParamMap(edit ? { vacancyId: TEST_VACANCY.vacancyId } : {});

    const fixture = TestBed.createComponent(VacancyCreate);
    fixture.detectChanges();

    return fixture.componentInstance;
  }

  function fill(component: VacancyCreate) {
    component.form.patchValue({
      departmentId: TEST_DEPARTMENT.departmentId,
      title: ' Software Engineer ',
      location: ' Jaffna ',
      description: 'Develop software.',
      hiringReason: 'Expand engineering.',
      openings: 2,
      minimumExperienceYears: 1,
      closingDate: '2099-01-15',
      requiredSkills: 'C#\nSQL Server\nc#',
      preferredSkills: 'Angular',
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();

    api.listDepartments.mockReturnValue(
      of({
        items: [TEST_DEPARTMENT],
        page: 1,
        pageSize: 100,
        totalCount: 1,
      }),
    );

    api.getDetails.mockReturnValue(of(TEST_VACANCY));

    api.create.mockReturnValue(
      of({
        success: true,
        code: 'created',
        message: 'Created',
        vacancy: TEST_VACANCY,
      }),
    );

    api.update.mockReturnValue(
      of({
        success: true,
        code: 'updated',
        message: 'Updated',
        vacancy: TEST_VACANCY,
      }),
    );

    TestBed.configureTestingModule({
      imports: [VacancyCreate],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: route },
        { provide: VacancyService, useValue: api },
      ],
    });
  });

  it('loads active departments for creation', () => {
    const component = render();

    expect(component.isEdit).toBe(false);
    expect(component.departments()).toEqual([TEST_DEPARTMENT]);
    expect(api.getDetails).not.toHaveBeenCalled();
  });

  it('rejects an incomplete form', () => {
    const component = render();
    component.save();

    expect(component.error()).not.toBe('');
    expect(api.create).not.toHaveBeenCalled();
  });

  it('trims and deduplicates skills', () => {
    expect(parseSkills(' C#\nc#\nSQL Server\n\n')).toEqual(['C#', 'SQL Server']);
  });

  it('creates a valid draft using normalized values', () => {
    const component = render();
    fill(component);
    component.save();

    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Software Engineer',
        location: 'Jaffna',
        requiredSkills: ['C#', 'SQL Server'],
      }),
    );

    expect(component.success()).not.toBe('');
    expect(component.savedId()).toBe(TEST_VACANCY.vacancyId);
  });

  it('saves normalized interview criteria with the draft', () => {
    const component = render();
    fill(component);
    component.addCriterion();
    component.scorecard.at(0).controls.label.setValue('  Technical Knowledge  ');
    component.save();

    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({
      interviewCriteria: [{ label: 'Technical Knowledge', weight: 1 }],
    }));
  });

  it.each([' ', 'technical knowledge', 'x'.repeat(201)])(
    'blocks a blank, duplicate or oversized criterion',
    (label) => {
      const component = render();
      fill(component);
      component.addCriterion();
      component.scorecard.at(0).controls.label.setValue('Technical Knowledge');
      component.addCriterion();
      component.scorecard.at(1).controls.label.setValue(label);
      component.save();

      expect(component.scorecardError()).toBeTruthy();
      expect(api.create).not.toHaveBeenCalled();
    },
  );

  it('caps the number of criterion rows at 100', () => {
    const component = render();
    for (let i = 0; i < 101; i++) component.addCriterion();
    expect(component.scorecard.length).toBe(100);
  });

  it('edits scorecard labels while retaining existing weights and sending the revision token', () => {
    api.getDetails.mockReturnValue(of({
      ...TEST_VACANCY,
      criteria: [
        { criterionId: 'first', kind: 'InterviewCriterion', label: 'Problem Solving', weight: 2 },
        { criterionId: 'flag', kind: 'ReviewFlag', label: 'Internal flag', weight: 0 },
      ],
    }));
    const component = render(true);
    expect(component.scorecard.length).toBe(1);
    component.scorecard.at(0).controls.label.setValue('Communication Skills');
    component.scorecard.at(0).controls.label.markAsDirty();
    component.save();

    expect(api.update).toHaveBeenCalledWith(TEST_VACANCY.vacancyId, expect.objectContaining({
      vacancyRevisionId: TEST_VACANCY.vacancyRevisionId,
      interviewCriteria: [{ label: 'Communication Skills', weight: 2 }],
    }));
  });

  it('sends an explicit empty scorecard when the final draft criterion is removed', () => {
    api.getDetails.mockReturnValue(of({
      ...TEST_VACANCY,
      criteria: [
        { criterionId: 'first', kind: 'InterviewCriterion', label: 'Problem Solving', weight: 1 },
      ],
    }));
    const component = render(true);
    component.removeCriterion(0);
    component.save();

    expect(api.update).toHaveBeenCalledWith(TEST_VACANCY.vacancyId, expect.objectContaining({
      interviewCriteria: [],
    }));
  });

  it('rejects whitespace-only required text', () => {
    const component = render();
    fill(component);

    component.form.controls.title.setValue('   ');
    component.save();

    expect(api.create).not.toHaveBeenCalled();
  });

  it('rejects fractional openings', () => {
    const component = render();
    fill(component);

    component.form.controls.openings.setValue(1.5);
    component.save();

    expect(api.create).not.toHaveBeenCalled();
  });

  it('rejects overlapping required and preferred skills', () => {
    const component = render();
    fill(component);

    component.form.controls.preferredSkills.setValue('c#');
    component.save();

    expect(api.create).not.toHaveBeenCalled();
    expect(component.error()).toContain('both required and preferred');
  });

  it('rejects past closing dates', () => {
    const component = render();
    fill(component);

    component.form.controls.closingDate.setValue('2000-01-01');
    component.save();

    expect(api.create).not.toHaveBeenCalled();
  });

  it('rejects invalid experience precision', () => {
    const component = render();
    fill(component);

    component.form.controls.minimumExperienceYears.setValue(1.234);
    component.save();

    expect(api.create).not.toHaveBeenCalled();
  });

  it('rejects a department outside the active list', () => {
    const component = render();
    fill(component);

    component.form.controls.departmentId.setValue('unknown');
    component.save();

    expect(api.create).not.toHaveBeenCalled();
  });

  it('prevents duplicate saves while a request is pending', () => {
    api.create.mockReturnValue(new Subject());

    const component = render();
    fill(component);

    component.save();
    component.save();

    expect(api.create).toHaveBeenCalledTimes(1);
  });

  it('blocks uncertain creation retries after a server failure', () => {
    api.create.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));

    const component = render();
    fill(component);

    component.save();
    component.save();

    expect(component.uncertainCreate()).toBe(true);
    expect(api.create).toHaveBeenCalledTimes(1);
  });

  it('loads existing values in edit mode', () => {
    const component = render(true);

    expect(component.isEdit).toBe(true);
    expect(component.form.controls.title.value).toBe(TEST_VACANCY.title);
    expect(component.form.controls.requiredSkills.value).toBe('C#\nSQL Server');
  });

  it('updates with the exact original revision tokens', () => {
    const component = render(true);

    component.form.controls.title.setValue('Senior Engineer');
    component.save();

    expect(api.update).toHaveBeenCalledWith(
      TEST_VACANCY.vacancyId,
      expect.objectContaining({
        title: 'Senior Engineer',
        vacancyRevisionId: TEST_VACANCY.vacancyRevisionId,
        rowVersion: TEST_VACANCY.rowVersion,
        revisionRowVersion: TEST_VACANCY.revisionRowVersion,
      }),
    );

    expect(api.update.mock.calls[0][1]).not.toHaveProperty('interviewCriteria');
    expect(api.create).not.toHaveBeenCalled();
  });

  it.each(['PendingApproval', 'Closed'])('blocks editing a %s vacancy', (status) => {
    api.getDetails.mockReturnValue(of({ ...TEST_VACANCY, status }));

    const component = render(true);
    component.save();

    expect(component.loadError()).not.toBe('');
    expect(api.update).not.toHaveBeenCalled();
  });

  it('blocks further updates after a concurrency conflict', () => {
    api.update.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409 })));

    const component = render(true);

    component.save();
    component.save();

    expect(component.stale()).toBe(true);
    expect(api.update).toHaveBeenCalledTimes(1);
  });

  it('reloads the latest revision after a conflict', () => {
    const component = render(true);

    component.stale.set(true);

    api.getDetails.mockReturnValue(
      of({
        ...TEST_VACANCY,
        title: 'Latest server title',
        rowVersion: 'AAAAAAAAAAM=',
      }),
    );

    component.loadVacancy();

    expect(component.stale()).toBe(false);
    expect(component.form.controls.title.value).toBe('Latest server title');
    expect(component.original()?.rowVersion).toBe('AAAAAAAAAAM=');
  });

  // SAFETY REGRESSION TESTS

  it('rejects impossible calendar dates', () => {
    const component = render();
    fill(component);

    component.form.controls.closingDate.setValue('2099-02-30');
    component.save();

    expect(api.create).not.toHaveBeenCalled();
    expect(component.error()).toContain('valid closing date');
  });

  it('allows navigation from a pristine form', () => {
    const component = render();

    expect(component.canLeave()).toBe(true);
  });

  it('protects unsaved changes when discard is declined', () => {
    const component = render();
    fill(component);
    component.form.markAsDirty();

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

    try {
      expect(component.canLeave()).toBe(false);
      expect(confirm).toHaveBeenCalledTimes(1);
    } finally {
      confirm.mockRestore();
    }
  });

  it('allows navigation after explicit discard confirmation', () => {
    const component = render();
    fill(component);
    component.form.markAsDirty();

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);

    try {
      expect(component.canLeave()).toBe(true);
    } finally {
      confirm.mockRestore();
    }
  });

  it('blocks navigation while saving', () => {
    api.create.mockReturnValue(new Subject());

    const component = render();
    fill(component);
    component.save();

    expect(component.canLeave()).toBe(false);
  });

  it('allows navigation after successful creation', () => {
    const component = render();
    fill(component);
    component.form.markAsDirty();
    component.save();

    expect(component.form.pristine).toBe(true);
    expect(component.canLeave()).toBe(true);
  });

  it('warns before unloading a dirty form', () => {
    const component = render();
    component.form.markAsDirty();

    const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent;

    component.protectUnsavedChanges(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it('does not reload when unsaved changes must be preserved', () => {
    const component = render(true);
    component.form.markAsDirty();

    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);

    try {
      component.loadVacancy();

      expect(api.getDetails).toHaveBeenCalledTimes(1);
    } finally {
      confirm.mockRestore();
    }
  });
});
