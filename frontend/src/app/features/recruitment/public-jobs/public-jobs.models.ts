export const EMPLOYMENT_TYPES = [
  'FullTime',
  'PartTime',
  'Contract',
  'Internship',
  'Temporary',
] as const;

export const WORK_MODES = ['Onsite', 'Hybrid', 'Remote'] as const;

export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export type WorkMode = (typeof WORK_MODES)[number];

export interface PublicJobQuery {
  search?: string;
  departmentId?: string;
  employmentType?: EmploymentType;
  workMode?: WorkMode;
  page?: number;
  pageSize?: number;
}

export interface PublicJobListItem {
  jobId: string;
  vacancyRevisionId: string;
  title: string;
  departmentName: string;
  employmentType: string;
  location: string;
  workMode: string;
  openings: number;
  closingDate: string;
  publishedAtUtc: string;
}

export interface PublicJobListResponse {
  page: number;
  pageSize: number;
  totalCount: number;
  items: PublicJobListItem[];
}

export interface PublicJobDetails extends PublicJobListItem {
  description: string;
  minimumExperienceYears: number | null;
  requiredSkills: string[];
  preferredSkills: string[];
}

export const EMPLOYMENT_TYPE_LABELS: Record<EmploymentType, string> = {
  FullTime: 'Full-time',
  PartTime: 'Part-time',
  Contract: 'Contract',
  Internship: 'Internship',
  Temporary: 'Temporary',
};
