import type {
  JiraConnection,
  JiraAccountQuery,
  CreateJiraSyncRunRequest,
  UpdateJiraMappingRequest,
  UpdateJiraConnectionRequest,
} from './jira.models';

export function validVersion(
  value: unknown,
  minimum = 1,
): value is number {
  return typeof value === 'number'
    && Number.isSafeInteger(value)
    && value >= minimum;
}

export function canManageJira(
  role: string,
  connection: JiraConnection | null,
): boolean {
  return role === 'HRManager'
    && connection?.canManage === true;
}

export function canReadJiraTasks(role: string): boolean {
  return role === 'HRManager' || role === 'Employee';
}

export function validConnectionRequest(
  request: UpdateJiraConnectionRequest,
): boolean {
  if (
    !validVersion(request.expectedConfigurationVersion, 0)
    || request.siteUrl.length > 500
    || !request.projectKey.trim()
    || request.projectKey.length > 100
    || /[\u0000-\u001f\u007f]/.test(request.projectKey)
  ) return false;

  try {
    const url = new URL(request.siteUrl.trim());

    return url.protocol === 'https:'
      && !!url.hostname
      && !url.username
      && !url.password
      && !url.search
      && !url.hash
      && url.pathname === '/';
  } catch {
    return false;
  }
}

export function validAccountQuery(
  request: JiraAccountQuery,
): boolean {
  const query = request.query?.trim() ?? '';
  const accountId = request.accountId?.trim() ?? '';
  const startAt = request.startAt ?? 0;

  if (
    !Number.isInteger(startAt)
    || startAt < 0
    || startAt > 1000
    || !!query === !!accountId
  ) return false;

  if (accountId) {
    return startAt === 0
      && accountId.length <= 255
      && !/[\s\u0000-\u001f\u007f]/.test(accountId);
  }

  return query.length >= 2
    && query.length <= 200
    && !/[\u0000-\u001f\u007f]/.test(query);
}

export function validMappingRequest(
  request: UpdateJiraMappingRequest,
): boolean {
  const accountId = request.jiraAccountId.trim();

  if (
    !accountId
    || accountId.length > 255
    || /[\s\u0000-\u001f\u007f]/.test(accountId)
    || !validVersion(request.expectedConfigurationVersion)
    || !validVersion(request.expectedMappingVersion, 0)
  ) return false;

  return (
    request.verificationMethod === 'AuthorizedLookup'
    && request.externalVerificationConfirmed === false
  ) || (
    request.verificationMethod === 'ExternalVerification'
    && request.externalVerificationConfirmed === true
  );
}

export function validSyncRequest(
  role: string,
  canManage: boolean,
  request: CreateJiraSyncRunRequest,
): boolean {
  if (!validVersion(request.expectedConfigurationVersion)) {
    return false;
  }

  if (role === 'HRManager') {
    return canManage
      && request.scope === 'Project'
      && request.expectedMappingVersion == null;
  }

  return role === 'Employee'
    && request.scope === 'Employee'
    && validVersion(request.expectedMappingVersion);
}

export function safeJiraUrl(
  value: string,
  issueKey: string,
): string | null {
  if (!/^[A-Za-z][A-Za-z0-9_]*-[0-9]+$/.test(issueKey)) {
    return null;
  }

  try {
    const url = new URL(value);

    if (
      url.protocol !== 'https:'
      || url.username
      || url.password
      || url.search
      || url.hash
      || url.pathname !== `/browse/${issueKey}`
    ) return null;

    return url.href;
  } catch {
    return null;
  }
}
