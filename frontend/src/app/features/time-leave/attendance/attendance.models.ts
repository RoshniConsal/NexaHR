export const ATTENDANCE_LOCATIONS = [
  'Office',
  'Remote',
  'Hybrid',
] as const;

export type AttendanceLocation =
  (typeof ATTENDANCE_LOCATIONS)[number];

export type AttendanceSessionStatus =
  | 'ClockedIn'
  | 'ClockedOut'
  | 'Incomplete';

export type AttendanceStatus =
  | AttendanceSessionStatus
  | 'OnApprovedLeave'
  | 'NotClockedIn'
  | 'NonWorkingDay';

export interface ClockInRequest {
  location: AttendanceLocation;
}

export interface ClockOutRequest {
  attendanceId: string;
  rowVersion: string;
}

export interface AttendanceQuery {
  employeeId?: string;
  departmentId?: string;
  fromDate?: string;
  toDate?: string;
  isLate?: boolean;
  isOpen?: boolean;
  isAttendanceOnApprovedLeave?: boolean;
  page?: number;
  pageSize?: number;
}

export interface AttendanceSessionResponse {
  id: string;
  employeeId: string;
  businessDate: string;
  clockInAtUtc: string;
  clockOutAtUtc: string | null;
  location: AttendanceLocation;
  calendarPolicyVersionId: string;
  calendarPolicyVersionNumber: number;
  isWorkingDay: boolean;
  isLate: boolean;
  isAttendanceOnApprovedLeave: boolean;
  isOpen: boolean;
  createdAtUtc: string;
  updatedAtUtc: string | null;
  rowVersion: string;
  status: AttendanceSessionStatus;
  isIncomplete: boolean;
  workedDurationMinutes: number | null;
}

export interface AttendancePageResponse {
  page: number;
  pageSize: number;
  totalCount: number;
  items: AttendanceSessionResponse[];
}

export interface AttendanceApiError {
  errorCode: string;
  message: string;
}

export function businessDateInColombo(
  date: Date = new Date(),
): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const value = (type: string) =>
    parts.find(part => part.type === type)?.value;

  return `${value('year')}-${value('month')}-${value('day')}`;
}

export function canClockOut(
  session: AttendanceSessionResponse,
  businessDate: string,
): boolean {
  return session.businessDate === businessDate
    && session.isOpen
    && !session.isIncomplete
    && session.status === 'ClockedIn'
    && session.clockOutAtUtc === null
    && !!session.rowVersion;
}
