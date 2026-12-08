export type OnboardingStatus = 'Pending' | 'Completed';
export type OnboardingOwner = 'Employee' | 'HRManager';
export type OnboardingTaskType = 'ProfileCompletion' | 'PolicyAcknowledgement' |
  'EquipmentProvision' | 'TeamInduction' | 'ExternalAccountConfirmation';

export interface OnboardingQuery {
  employeeId?: string;
  departmentId?: string;
  status?: OnboardingStatus;
  ownerRole?: OnboardingOwner;
  page?: number;
  pageSize?: number;
}

export interface OnboardingProgress {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionPercentage: number;
  isComplete: boolean;
}

export interface OnboardingTask {
  taskId: string;
  employeeId: string;
  activationId: string;
  taskKey: string;
  taskVersion: number;
  taskType: OnboardingTaskType;
  title: string;
  description: string;
  ownerRole: OnboardingOwner;
  assignedUserId: string | null;
  dueDate: string;
  status: OnboardingStatus;
  createdAtUtc: string;
  completedByUserId: string | null;
  completedAtUtc: string | null;
  completionNote: string | null;
  policyId: string | null;
  policyVersionId: string | null;
  policyVersion: number | null;
  policyAcknowledgementId: string | null;
  policyAcknowledgedAtUtc: string | null;
  policyVersionUrl: string | null;
  policyAcknowledgementUrl: string | null;
  canComplete: boolean;
  canAcknowledgePolicy: boolean;
  rowVersion: string;
}

export interface OnboardingPage {
  items: readonly OnboardingTask[];
  progress: OnboardingProgress;
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface EmployeeOnboardingResponse {
  employeeId: string;
  employeeNumber: string;
  fullName: string;
  departmentId: string;
  joiningDate: string;
  progress: OnboardingProgress;
  tasks: readonly OnboardingTask[];
}

export interface CompleteOnboardingTaskRequest {
  taskVersion: number;
  rowVersion: string;
  completed: true;
  completionNote?: string | null;
}

export interface OnboardingCompletionResponse {
  task: OnboardingTask;
  progress: OnboardingProgress;
  isReplay: boolean;
}

export interface OnboardingErrorResponse {
  success: false;
  code: string;
  message: string;
}
