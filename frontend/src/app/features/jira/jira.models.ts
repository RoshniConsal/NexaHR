export type JiraSyncScope = 'Project' | 'Employee';

export type JiraVerificationMethod =
  | 'AuthorizedLookup'
  | 'ExternalVerification';

export interface JiraConnection {
  connectionId: string | null;
  isConfigured: boolean;
  siteUrl: string | null;
  projectId: string | null;
  projectKey: string | null;
  configurationVersion: number | null;
  connectionStatus: string;
  lastSyncStatus: string | null;
  lastSuccessfulSyncAtUtc: string | null;
  lastSyncCompletedAtUtc: string | null;
  lastSyncErrorCode: string | null;
  isStale: boolean;
  canManage: boolean;
}

export interface UpdateJiraConnectionRequest {
  siteUrl: string;
  projectKey: string;
  expectedConfigurationVersion: number;
}

export interface JiraAccount {
  accountId: string;
  displayName: string;
  isActive: boolean;
  accountType: string | null;
}

export interface JiraAccountQuery {
  query?: string;
  accountId?: string;
  startAt?: number;
}

export interface JiraAccountSearchResponse {
  accounts: JiraAccount[];
  startAt: number;
  hasMore: boolean;
}

export interface JiraEmployeeMapping {
  mappingId: string;
  employeeId: string;
  employeeNumber: string;
  employeeIsActive: boolean;
  jiraAccountId: string;
  verificationMethod: JiraVerificationMethod;
  verifiedByUserId: string;
  verifiedAtUtc: string;
  mappingVersion: number;
  configurationVersion: number;
  isActive: boolean;
}

export interface JiraMappingQuery {
  employeeId?: string;
  page?: number;
  pageSize?: number;
}

export interface JiraMappingListResponse {
  mappings: JiraEmployeeMapping[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface UpdateJiraMappingRequest {
  jiraAccountId: string;
  verificationMethod: JiraVerificationMethod;
  expectedConfigurationVersion: number;
  expectedMappingVersion: number;
  externalVerificationConfirmed: boolean;
}

export interface JiraMappingRemovalResponse {
  mappingId: string;
  employeeId: string;
  mappingVersion: number;
  isActive: boolean;
  removedAtUtc: string;
}

export interface CreateJiraSyncRunRequest {
  scope: JiraSyncScope;
  expectedConfigurationVersion: number;
  expectedMappingVersion?: number | null;
}

export interface JiraSyncRun {
  runId: string;
  scope: JiraSyncScope;
  status: string;
  configurationVersion: number;
  mappingVersion: number | null;
  requestedAtUtc: string;
  startedAtUtc: string | null;
  completedAtUtc: string | null;
  pagesFetched: number;
  issuesFetched: number;
  errorCode: string | null;
}

export interface JiraTask {
  issueKey: string;
  summary: string;
  status: string;
  priority: string | null;
  projectKey: string;
  dueDate: string | null;
  openInJiraUrl: string;
}

export interface JiraTaskQuery {
  page?: number;
  pageSize?: number;
  runId?: string;
}

export interface JiraTasksResponse {
  tasks: JiraTask[];
  page: number;
  pageSize: number;
  totalCount: number;
  connectionStatus: string;
  isMappingRequired: boolean;
  isStale: boolean;
  lastSuccessfulSyncAtUtc: string | null;
  latestSyncRun: JiraSyncRun | null;
  requestedSyncRun: JiraSyncRun | null;
  configurationVersion: number | null;
  mappingVersion: number | null;
}
