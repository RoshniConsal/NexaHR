export interface AttendanceEmployeeIdentity {
  id: string;
  userId: string;
  employeeNumber: string;
  fullName: string;
  departmentId: string;
  department: string;
  designation: string;
  employmentType: string;
  joiningDate: string;
  workEmail: string | null;
  workEmailVerifiedAtUtc: string | null;
  isActive: boolean;
  rowVersion: string;
}

export interface EmployeeDirectoryPage {
  items: AttendanceEmployeeIdentity[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface EmployeeDirectoryResult {
  success: boolean;
  code: string;
  message: string;
  data: EmployeeDirectoryPage | null;
}

export function resolveOwnEmployee(
  employees: readonly AttendanceEmployeeIdentity[],
  userId: string,
): AttendanceEmployeeIdentity | null {
  if (!userId.trim()) {
    return null;
  }

  const matches = employees.filter(
    employee => employee.userId.toLowerCase()
      === userId.toLowerCase(),
  );

  if (
    matches.length !== 1
    || !matches[0].id
    || !matches[0].isActive
  ) {
    return null;
  }

  return matches[0];
}
