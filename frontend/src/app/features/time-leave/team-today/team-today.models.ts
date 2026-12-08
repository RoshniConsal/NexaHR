export const TEAM_STATUSES = [
  'ClockedIn',
  'ClockedOut',
  'OnApprovedLeave',
  'NotClockedIn',
  'NonWorkingDay',
] as const;

export type TeamStatus =
  (typeof TEAM_STATUSES)[number];

export interface TeamTodayQuery {
  departmentId?: string;
  search?: string;
  status?: TeamStatus;
  page: number;
  pageSize: number;
}

export interface TeamTodayMember {
  employeeId: string;
  employeeNumber: string;
  fullName: string;
  departmentId: string;
  departmentName: string;
  status: TeamStatus;
  isWorkingDay: boolean;
  isOnApprovedLeave: boolean;
  isLate: boolean;
  hasAttendanceException: boolean;
  attendanceId: string | null;
  clockInAtUtc: string | null;
  clockOutAtUtc: string | null;
}

export interface TeamTodayCounts {
  totalEmployees: number;
  clockedIn: number;
  clockedOut: number;
  onApprovedLeave: number;
  notClockedIn: number;
  nonWorkingDay: number;
  lateCount: number;
  attendanceExceptionCount: number;
}

export interface TeamTodayResponse {
  businessDate: string;
  businessTimeZone: string;
  calendarPolicyVersionId: string;
  calendarPolicyVersionNumber: number;
  counts: TeamTodayCounts;
  page: number;
  pageSize: number;
  totalCount: number;
  members: TeamTodayMember[];
  refreshedAtUtc: string;
}

export function teamStatusLabel(
  status: TeamStatus,
): string {
  const labels: Record<TeamStatus, string> = {
    ClockedIn: 'Clocked In',
    ClockedOut: 'Clocked Out',
    OnApprovedLeave: 'On Approved Leave',
    NotClockedIn: 'Not Clocked In',
    NonWorkingDay: 'Non-working Day',
  };

  return labels[status] ?? 'Unknown status';
}
