export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface WorkCalendar {
  id: string;
  versionNumber: number;
  effectiveFrom: string;
  workingDays: Weekday[];
  standardStartTime: string;
  graceMinutes: number;
  businessTimeZone: string;
  rowVersion: string;
}

export interface Holiday {
  holidayId: string;
  holidayDate: string;
  name: string;
  calendarPolicyVersionId: string;
  calendarVersionNumber: number;
}

export interface CalendarVersion extends WorkCalendar {
  changeReason: string;
  createdAtUtc: string;
  createdByUserId: string | null;
  isCurrentlyEffective: boolean;
  holidays: Holiday[];
}

export interface CalendarRevision {
  effectiveFrom: string;
  changeReason: string;
  rowVersion: string;
}

export interface UpdateCalendarRequest
  extends CalendarRevision {
  workingDays: Weekday[];
  standardStartTime: string;
  graceMinutes: number;
}

export interface HolidayImpactChange {
  operation: string;
  holidayId?: string;
  holidayDate?: string;
  name?: string;
}

export interface CalendarImpactRequest {
  effectiveFrom: string;
  workingDays?: Weekday[];
  standardStartTime?: string;
  graceMinutes?: number;
  holidayChanges?: HolidayImpactChange[];
}

export interface AffectedCalendarRequest {
  requestId: string;
  employeeId: string;
  requestType: string;
  startDate: string;
  endDate: string;
  previousCalculatedDays: number | null;
  proposedCalculatedDays: number | null;
  impactReason: string;
  requiresRevalidation: boolean;
}

export interface CalendarImpact {
  effectiveFrom: string;
  affectedPendingRequestCount: number;
  affectedPendingRequests: AffectedCalendarRequest[];
  warnings: string[];
}

export interface CalendarChange {
  calendar: WorkCalendar;
  impact: CalendarImpact;
  holiday: Holiday | null;
}

export interface CreateHolidayRequest
  extends CalendarRevision {
  holidayDate: string;
  name: string;
}

export interface UpdateHolidayRequest
  extends CalendarRevision {
  holidayDate?: string;
  name?: string;
}

export type DeleteHolidayRequest = CalendarRevision;
