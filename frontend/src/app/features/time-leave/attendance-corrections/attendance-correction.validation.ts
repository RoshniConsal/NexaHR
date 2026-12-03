import {
  ATTENDANCE_LOCATIONS,
  businessDateInColombo,
} from '../attendance/attendance.models';

import type {
  AttendanceSessionResponse,
} from '../attendance/attendance.models';

import type {
  CorrectionDraft,
  CorrectionScope,
  CorrectionSummary,
  CorrectionDecision,
  CreateCorrectionRequest,
} from './attendance-correction.models';

export function allowedCorrectionScopes(
  role: string,
): CorrectionScope[] {
  switch (role) {
    case 'Employee':
      return ['Own'];
    case 'HRManager':
      return ['Own', 'Inbox'];
    case 'CEO':
      return ['Inbox'];
    default:
      return [];
  }
}

export function canSubmitCorrection(
  role: string,
): boolean {
  return role === 'Employee' || role === 'HRManager';
}

export function canDecideCorrection(
  role: string,
  scope: CorrectionScope,
  request: CorrectionSummary,
  ownEmployeeId: string | null,
): boolean {
  if (
    scope !== 'Inbox'
    || request.status !== 'Pending'
    || request.requiredApproverRole !== role
    || !validRowVersion(request.rowVersion)
    || !request.employeeId
    || (
      ownEmployeeId !== null
      && request.employeeId.toLowerCase()
        === ownEmployeeId.toLowerCase()
    )
  ) {
    return false;
  }

  return (
    role === 'HRManager'
    && request.requesterRole === 'Employee'
  ) || (
    role === 'CEO'
    && request.requesterRole === 'HRManager'
  );
}

export function validRowVersion(
  value: string,
): boolean {
  if (!/^[A-Za-z0-9+/]{11}=$/.test(value)) {
    return false;
  }

  try {
    const decoded = atob(value);

    return decoded.length === 8
      && btoa(decoded) === value;
  } catch {
    return false;
  }
}

export function validBusinessDate(
  date: string,
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  const value = new Date(`${date}T00:00:00Z`);

  return Number.isFinite(value.getTime())
    && value.toISOString().slice(0, 10) === date;
}

export function colomboTimeToIso(
  date: string,
  time: string,
): string {
  if (
    !validBusinessDate(date)
    || !/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)
  ) {
    throw new Error('Select a valid date and time.');
  }

  const fullTime = time.length === 5
    ? `${time}:00`
    : time;

  return new Date(
    `${date}T${fullTime}+05:30`,
  ).toISOString();
}

export function buildCorrectionRequest(
  draft: CorrectionDraft,
  joiningDate: string,
  original: AttendanceSessionResponse | null,
  ownEmployeeId: string,
  now: Date = new Date(),
): CreateCorrectionRequest {
  const today = businessDateInColombo(now);

  if (
    !validBusinessDate(draft.businessDate)
    || !validBusinessDate(joiningDate)
    || draft.businessDate > today
    || draft.businessDate < joiningDate
  ) {
    throw new Error(
      'Select a valid date on or after your joining date.',
    );
  }

  if (!ownEmployeeId.trim()) {
    throw new Error('A verified employee identity is required.');
  }

  if (!ATTENDANCE_LOCATIONS.includes(draft.location)) {
    throw new Error('Select a valid work location.');
  }

  const reason = draft.reason.trim();

  if (!reason || reason.length > 1000) {
    throw new Error(
      'A reason of up to 1000 characters is required.',
    );
  }

  const clockIn = colomboTimeToIso(
    draft.businessDate,
    draft.clockIn,
  );

  const clockOut = draft.clockOut
    ? colomboTimeToIso(
        draft.businessDate,
        draft.clockOut,
      )
    : null;

  if (
    Date.parse(clockIn) > now.getTime()
    || (
      clockOut !== null
      && Date.parse(clockOut) > now.getTime()
    )
  ) {
    throw new Error(
      'Proposed times cannot be in the future.',
    );
  }

  if (
    clockOut !== null
    && Date.parse(clockOut) <= Date.parse(clockIn)
  ) {
    throw new Error(
      'Clock-out must be later than clock-in.',
    );
  }

  if (
    original
    && (
      !original.id
      || original.businessDate !== draft.businessDate
      || original.employeeId.toLowerCase()
        !== ownEmployeeId.toLowerCase()
      || !validRowVersion(original.rowVersion)
    )
  ) {
    throw new Error(
      'The original attendance record must be refreshed.',
    );
  }

  return {
    businessDate: draft.businessDate,
    attendanceId: original?.id ?? null,
    originalAttendanceRowVersion:
      original?.rowVersion ?? null,
    proposedClockInAt: clockIn,
    proposedClockOutAt: clockOut,
    location: draft.location,
    reason,
  };
}

export function validateDecision(
  decision: CorrectionDecision,
  comment: string,
  rowVersion: string,
): string | null {
  if (
    decision !== 'Approved'
    && decision !== 'Rejected'
  ) {
    throw new Error('Select a valid decision.');
  }

  if (!validRowVersion(rowVersion)) {
    throw new Error(
      'Correction version is invalid. Refresh first.',
    );
  }

  const normalized = comment.trim();

  if (normalized.length > 1000) {
    throw new Error(
      'Comment cannot exceed 1000 characters.',
    );
  }

  if (decision === 'Rejected' && !normalized) {
    throw new Error('Rejection requires a comment.');
  }

  return normalized || null;
}
