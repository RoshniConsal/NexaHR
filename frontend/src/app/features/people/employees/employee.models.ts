export interface EmployeePageQuery {
  page?: number;
  pageSize?: number;
}

export interface EmployeeDirectoryQuery extends EmployeePageQuery {
  search?: string | null;
  departmentId?: string | null;
  isActive?: boolean | null;
}

export interface EmployeePage<T> {
  items: readonly T[];
  page: number;
  pageSize: number;
  totalCount: number;
}

interface EmployeeSummary {
  id: string;
  fullName: string;
  designation: string;
  department: string;
  isActive: boolean;
}

export interface EmployeeDirectoryItem extends EmployeeSummary {
  role: 'Employee';
}

export interface EmployeeDetailsResponse extends EmployeeSummary {
  userId: string;
  employeeNumber: string;
  departmentId: string;
  employmentType: string;
  /** DateOnly in YYYY-MM-DD format. */
  joiningDate: string;
  workEmail: string | null;
  workEmailVerifiedAtUtc: string | null;
  rowVersion: string;
}

export type EmployeeProjection = EmployeeDirectoryItem | EmployeeDetailsResponse;
export type EmployeeDirectoryResponse = EmployeePage<EmployeeProjection>;

export interface UpdateEmployeeRequest {
  departmentId?: string | null;
  designation?: string | null;
  employmentType?: string | null;
  reason: string;
  rowVersion: string;
}

export interface RequestWorkEmailVerification {
  workEmail: string;
}

export interface ConfirmWorkEmailVerification {
  token: string;
}

export interface WorkEmailVerificationResponse {
  verificationId: string;
  expiresAtUtc: string;
}

export interface EmploymentHistoryItem {
  id: string;
  changeType: string;
  previousValuesJson: string | null;
  newValuesJson: string | null;
  reason: string;
  changedAtUtc: string;
}

export type EmploymentHistoryResponse = EmployeePage<EmploymentHistoryItem>;

export interface EmployeeOperationResult<T> {
  success: boolean;
  code: string;
  message: string;
  data: T | null;
}

export interface EmployeeValidationProblem {
  status?: number;
  title?: string;
  errors: Readonly<Record<string, readonly string[]>>;
}

export interface EmployeeDepartment {
  departmentId: string;
  name: string;
  isArchived: boolean;
}
