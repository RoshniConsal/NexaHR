export interface PolicyQuery {
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface PolicyResult<T> {
  success: boolean;
  code: string;
  message: string;
  data?: T | null;
}

export interface PolicyListItem {
  id: string;
  title: string;
  currentPublishedVersion: number | null;
  requiresAcknowledgement: boolean;
  isAcknowledged: boolean;
  publishedAtUtc: string | null;
  hasDraft: boolean | null;
}

export interface PolicyPage {
  items: readonly PolicyListItem[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export interface PolicyDraft {
  title: string;
  content: string;
  requiresAcknowledgement: boolean;
  visibleToEmployees: boolean;
  visibleToHr: boolean;
  visibleToCeo: boolean;
}

export interface PolicyDraftUpdate extends PolicyDraft {
  rowVersion: string;
}

export interface PolicyPublication {
  rowVersion: string;
}

export interface PolicyVersionSummary {
  version: number;
  title: string;
  requiresAcknowledgement: boolean;
  publishedAtUtc: string;
  isAcknowledged: boolean;
  acknowledgedAtUtc: string | null;
}

export interface PolicyVersion extends PolicyVersionSummary {
  policyId: string;
  content: string;
}

export interface PolicyDetails {
  id: string;
  currentPublishedVersion: number | null;
  currentVersion: PolicyVersion | null;
  versions: readonly PolicyVersionSummary[];
  draft: PolicyDraft | null;
  rowVersion: string | null;
}

export interface PolicyAcknowledgement {
  policyId: string;
  version: number;
  acknowledgedAtUtc: string;
}
