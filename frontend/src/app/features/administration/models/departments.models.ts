export interface DepartmentQuery {
  search?: string;
  includeArchived?: boolean;
  page?: number;
  pageSize?: number;
}

export interface DepartmentResponse {
  departmentId: string;
  name: string;
  description: string | null;
  isArchived: boolean;
  createdAtUtc: string | null;
  updatedAtUtc: string | null;
  archivedAtUtc: string | null;
  rowVersion: string | null;
}

export interface DepartmentListResponse {
  items: DepartmentResponse[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface CreateDepartmentRequest {
  name: string;
  description?: string | null;
}

export interface UpdateDepartmentRequest {
  name?: string | null;
  description?: string | null;
  clearDescription?: boolean;
  rowVersion: string;
}

export interface ArchiveDepartmentRequest {
  reason: string;
  rowVersion: string;
}

export interface DepartmentOperationResponse {
  success: boolean;
  code: string;
  message: string;
  department: DepartmentResponse | null;
}
