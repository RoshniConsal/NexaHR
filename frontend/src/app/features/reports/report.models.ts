export const hiringStages = [
  'Applied', 'UnderReview', 'Shortlisted', 'Interview', 'OfferSent', 'OfferAccepted',
  'Hired', 'Rejected', 'Withdrawn', 'OfferDeclined',
] as const;

export const attendanceSessionStatuses = ['ClockedIn', 'ClockedOut', 'Incomplete'] as const;
export const attendanceDayStatuses = ['OnApprovedLeave', 'NotClockedIn', 'NonWorkingDay'] as const;
export const leaveStatuses = ['Pending', 'Approved', 'Rejected', 'Cancelled'] as const;

type DateRange = { fromDate?: string; toDate?: string };
type DepartmentScope = { departmentId?: string };

export interface ReportFiltersByType {
  hiring: DateRange & DepartmentScope & { vacancyId?: string; stage?: typeof hiringStages[number] };
  workforce: DepartmentScope & { status?: 'Active' };
  attendance: DateRange & DepartmentScope & { status?: typeof attendanceSessionStatuses[number] | typeof attendanceDayStatuses[number] };
  leave: DateRange & DepartmentScope & { status?: typeof leaveStatuses[number] };
}

export type ReportType = keyof ReportFiltersByType;
export type ReportRequest = {
  [Type in ReportType]: { type: Type; filters: ReportFiltersByType[Type] }
}[ReportType];

export interface ReportPagination {
  page: number;
  pageSize: number;
}

export interface AppliedReportFilters {
  fromDate: string | null;
  toDate: string | null;
  departmentId: string | null;
  vacancyId: string | null;
  stage: string | null;
  status: string | null;
}

export interface ReportMetric {
  key: string;
  label: string;
  value: number | null;
  status: string;
  definition: string;
}

export interface ReportColumn {
  key: string;
  label: string;
  dataType: 'string' | 'guid' | 'date' | 'datetime' | 'number' | 'boolean';
}

export type ReportCell = string | number | boolean | null;
export type ReportRow = Readonly<Record<string, ReportCell>>;

export interface ReportResponse extends ReportPagination {
  reportType: ReportType;
  projection: 'detailed' | 'aggregate';
  asOfUtc: string;
  timeZone: string;
  filters: AppliedReportFilters;
  metrics: readonly ReportMetric[];
  columns: readonly ReportColumn[];
  rows: readonly ReportRow[];
  totalCount: number;
}

export interface ReportError {
  code: string;
  message: string;
}
