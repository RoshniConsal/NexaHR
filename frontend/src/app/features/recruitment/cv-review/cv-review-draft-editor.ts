import { NgTemplateOutlet } from '@angular/common';
import { Component, input, output } from '@angular/core';

import {
  CV_DRAFT_LIMITS,
  EMPTY_EDUCATION,
  EMPTY_EXPERIENCE,
  type CvDraftErrors,
  type CvDraftFields,
} from './cv-review-draft.validation';
import type {
  CvDuplicateResolutionValues,
  CvEducationValue,
  CvExperienceValue,
  CvReviewDuplicateFlagsResponse,
  CvStructuredValues,
} from './cv-review.models';

type FieldKind = 'text' | 'email' | 'tel' | 'year' | 'month' | 'boolean' | 'multiline';
type Collection = 'skills' | 'education' | 'experience';
type Contact = 'email' | 'phone';

const limits = CV_DRAFT_LIMITS;

function nullableText(value: string): string | null {
  return value === '' ? null : value;
}

function replaceItem<T>(items: readonly T[], index: number, item: T): T[] {
  return items.map((current, position) => (index === position ? item : current));
}

@Component({
  selector: 'app-cv-review-draft-editor',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './cv-review-draft-editor.html',
  styleUrl: './cv-review-draft-editor.scss',
})
export class CvReviewDraftEditor {
  readonly draft = input.required<CvDraftFields>();
  readonly errors = input.required<CvDraftErrors>();
  readonly disabled = input(false);
  readonly canSave = input(false);
  readonly saving = input(false);
  readonly canCopyProfile = input(false);
  readonly canCopyExtraction = input(false);
  readonly flags = input<CvReviewDuplicateFlagsResponse>();
  readonly draftChange = output<CvDraftFields>();
  readonly save = output<void>();
  readonly copyProfile = output<void>();
  readonly copyExtraction = output<void>();

  readonly limits = limits;
  readonly currentYear = new Date().getUTCFullYear();
  readonly contacts = [
    { key: 'email', label: 'Email', resolution: 'emailResolution', reason: 'emailReason' },
    { key: 'phone', label: 'Phone', resolution: 'phoneResolution', reason: 'phoneReason' },
  ] as const;
  readonly personalFields = [
    { key: 'fullName', label: 'Full name', kind: 'text', max: limits.fullName },
    { key: 'email', label: 'Email', kind: 'email', max: limits.email },
    { key: 'phoneNumber', label: 'Phone', kind: 'tel', max: limits.phoneNumber },
  ] as const;
  readonly educationFields = [
    { key: 'institution', label: 'Institution', kind: 'text', max: limits.recordText },
    { key: 'qualification', label: 'Qualification', kind: 'text', max: limits.recordText },
    { key: 'fieldOfStudy', label: 'Field of study', kind: 'text', max: limits.recordText },
    { key: 'startYear', label: 'Start year', kind: 'year', max: null },
    { key: 'endYear', label: 'End year', kind: 'year', max: null },
    { key: 'isOngoing', label: 'Ongoing', kind: 'boolean', max: null },
  ] as const;
  readonly experienceFields = [
    { key: 'employer', label: 'Employer', kind: 'text', max: limits.recordText },
    { key: 'jobTitle', label: 'Job title', kind: 'text', max: limits.recordText },
    { key: 'startYear', label: 'Start year', kind: 'year', max: null },
    { key: 'startMonth', label: 'Start month', kind: 'month', max: null },
    { key: 'endYear', label: 'End year', kind: 'year', max: null },
    { key: 'endMonth', label: 'End month', kind: 'month', max: null },
    { key: 'isCurrent', label: 'Current role', kind: 'boolean', max: null },
    { key: 'description', label: 'Description', kind: 'multiline', max: limits.description },
  ] as const;

  fieldValue(event: Event, kind: FieldKind): string | number | boolean | null {
    const target = event.target as HTMLInputElement;
    if (kind === 'boolean') return target.value === '' ? null : target.value === 'true';
    if (kind === 'year' || kind === 'month') {
      return target.value === '' && !target.validity.badInput ? null : target.valueAsNumber;
    }
    return nullableText(target.value);
  }

  setPersonal(key: 'fullName' | 'email' | 'phoneNumber', event: Event): void {
    this.updateValues({ [key]: this.fieldValue(event, 'text') });
  }

  setSkill(index: number, event: Event): void {
    const skills = replaceItem(
      this.draft().values.skills,
      index,
      (event.target as HTMLInputElement).value,
    );
    this.updateValues({ skills });
  }

  setEducation(index: number, key: keyof CvEducationValue, kind: FieldKind, event: Event): void {
    const entries = this.draft().values.education;
    this.updateValues({
      education: replaceItem(entries, index, {
        ...entries[index],
        [key]: this.fieldValue(event, kind),
      }),
    });
  }

  setExperience(index: number, key: keyof CvExperienceValue, kind: FieldKind, event: Event): void {
    const entries = this.draft().values.experience;
    this.updateValues({
      experience: replaceItem(entries, index, {
        ...entries[index],
        [key]: this.fieldValue(event, kind),
      }),
    });
  }

  add(collection: Collection): void {
    const { skills, education, experience } = this.draft().values;
    switch (collection) {
      case 'skills':
        if (skills.length < limits.skills) this.updateValues({ skills: [...skills, ''] });
        break;
      case 'education':
        if (education.length < limits.education)
          this.updateValues({ education: [...education, EMPTY_EDUCATION] });
        break;
      case 'experience':
        if (experience.length < limits.experience)
          this.updateValues({ experience: [...experience, EMPTY_EXPERIENCE] });
        break;
    }
  }

  remove(collection: Collection, index: number): void {
    const entries = this.draft().values[collection];
    this.updateValues({ [collection]: entries.filter((_, position) => index !== position) });
  }

  setResolution(contact: Contact, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const decision = value === 'Acknowledged' || value === 'NoDuplicate' ? value : null;
    const reason =
      decision === 'Acknowledged' ? this.draft().duplicateResolution[`${contact}Reason`] : null;
    this.updateResolution({ [`${contact}Resolution`]: decision, [`${contact}Reason`]: reason });
  }

  setReason(contact: Contact, event: Event): void {
    this.updateResolution({ [`${contact}Reason`]: this.fieldValue(event, 'text') });
  }

  submit(event: Event): void {
    event.preventDefault();
    if (this.canSave() && !this.disabled()) this.save.emit();
  }

  private updateValues(values: Partial<CvStructuredValues>): void {
    if (this.disabled()) return;
    const current = this.draft();
    this.draftChange.emit({ ...current, values: { ...current.values, ...values } });
  }

  private updateResolution(resolution: Partial<CvDuplicateResolutionValues>): void {
    if (this.disabled()) return;
    const current = this.draft();
    this.draftChange.emit({
      ...current,
      duplicateResolution: { ...current.duplicateResolution, ...resolution },
    });
  }
}
