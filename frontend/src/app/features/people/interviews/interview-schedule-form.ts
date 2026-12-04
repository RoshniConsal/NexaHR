import { Component, inject, input, output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { InterviewMode, InterviewScheduleItem } from './interview.models';
import { httpsMeetingUrl } from './interview-view';

export interface InterviewScheduleFields {
  label: string;
  startsAtUtc: string;
  endsAtUtc: string;
  mode: InterviewMode;
  location: string;
}

export interface InterviewScheduleSubmission {
  fields: InterviewScheduleFields;
  interviewers: string | null;
  roundNumber: number | null;
  reason: string;
}

function toColomboInput(value: string): string {
  return new Date(Date.parse(value) + 330 * 60_000).toISOString().slice(0, -1);
}

function toUtc(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value);
  if (!match) return null;
  const wallTime = `${match[1]}:${match[2] ?? '00'}.${(match[3] ?? '').padEnd(3, '0')}`;
  const instant = new Date(wallTime + 'Z');
  if (!Number.isFinite(instant.valueOf()) || instant.toISOString() !== wallTime + 'Z') return null;
  return new Date(wallTime + '+05:30').toISOString();
}

@Component({
  selector: 'app-interview-schedule-form',
  imports: [ReactiveFormsModule],
  templateUrl: './interview-schedule-form.html',
  styleUrl: './interview-screens.scss',
})
export class InterviewScheduleForm {
  readonly current = input<InterviewScheduleItem>();
  readonly usedRounds = input<readonly number[]>([]);
  readonly submitting = input(false);
  readonly blocked = input(false);
  readonly submitSchedule = output<InterviewScheduleSubmission>();
  readonly validation = signal('');
  readonly form = inject(FormBuilder).group({
    roundNumber: [null as number | null],
    label: [''],
    starts: [''],
    ends: [''],
    mode: ['Online'],
    location: [''],
    interviewers: [''],
    reason: [''],
  });

  ngOnInit(): void {
    const current = this.current();
    if (current) {
      this.form.patchValue({
        label: current.label,
        starts: toColomboInput(current.startsAtUtc),
        ends: toColomboInput(current.endsAtUtc),
        mode: current.mode,
        location: current.location,
      });
    }
  }

  submit(): void {
    if (this.submitting() || this.blocked()) return;
    const current = this.current();
    const value = this.form.getRawValue();
    const label = (current?.label ?? value.label ?? '').trim();
    const roundNumber = value.roundNumber;
    const reason = value.reason?.trim() ?? '';
    const interviewers = value.interviewers?.trim() || null;
    const location = value.location?.trim() ?? '';
    const startsAtUtc = toUtc(value.starts ?? '');
    const endsAtUtc = toUtc(value.ends ?? '');

    let error = '';
    if (!current && (roundNumber === null || !Number.isInteger(roundNumber) ||
        roundNumber < 1 || roundNumber > 2147483647)) {
      error = 'Enter a positive whole round number.';
    } else if (!current && roundNumber !== null && this.usedRounds().includes(roundNumber)) {
      error = 'That round number is already recorded. Choose another.';
    } else if (!label || label.length > 200) {
      error = 'Enter a round label of up to 200 characters.';
    } else if (!startsAtUtc || !endsAtUtc) {
      error = 'Enter valid start and end dates and times.';
    } else if (Date.parse(startsAtUtc) <= Date.now()) {
      error = 'Choose a start time in the future.';
    } else if (endsAtUtc <= startsAtUtc) {
      error = 'Choose an end time after the start time.';
    } else if (value.mode !== 'Online' && value.mode !== 'Onsite') {
      error = 'Select an interview mode.';
    } else if (!location || location.length > 2000) {
      error = value.mode === 'Online' ? 'Enter a meeting URL of up to 2000 characters.'
        : 'Enter a physical location of up to 2000 characters.';
    } else if (value.mode === 'Online' && !httpsMeetingUrl(location)) {
      error = 'Enter a valid HTTPS meeting URL without credentials.';
    } else if (!current && interviewers && interviewers.length > 1000) {
      error = 'Enter up to 1000 characters for interviewers.';
    } else if (current && (!reason || reason.length > 1000)) {
      error = 'Enter a rescheduling reason of up to 1000 characters.';
    } else if (current && Date.parse(startsAtUtc) === Date.parse(current.startsAtUtc) &&
      Date.parse(endsAtUtc) === Date.parse(current.endsAtUtc) &&
      value.mode === current.mode && location === current.location) {
      error = 'Change the schedule, mode, or location before saving.';
    }

    this.validation.set(error);
    if (error || !startsAtUtc || !endsAtUtc || (value.mode !== 'Online' && value.mode !== 'Onsite')) return;
    this.submitSchedule.emit({
      fields: { label, startsAtUtc, endsAtUtc, mode: value.mode, location },
      roundNumber, interviewers, reason,
    });
  }
}
