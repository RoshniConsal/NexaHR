import { describe, expect, it } from 'vitest';

import {
  validVersion,
  canManageJira,
  canReadJiraTasks,
  validConnectionRequest,
  validAccountQuery,
  validMappingRequest,
  validSyncRequest,
  safeJiraUrl,
} from './jira.validation';

describe('Jira validation', () => {
  it('requires safe integer versions', () => {
    expect(validVersion(1)).toBe(true);
    expect(validVersion(0)).toBe(false);
    expect(validVersion(0, 0)).toBe(true);
    expect(validVersion(-1)).toBe(false);
    expect(validVersion(1.5)).toBe(false);
    expect(validVersion(Number.MAX_SAFE_INTEGER + 1)).toBe(false);
  });

  it('denies management without server permission', () => {
    expect(canManageJira('HRManager', null)).toBe(false);
    expect(canManageJira('Employee', null)).toBe(false);
  });

  it('limits task access to Employee and HR Manager', () => {
    expect(canReadJiraTasks('Employee')).toBe(true);
    expect(canReadJiraTasks('HRManager')).toBe(true);
    expect(canReadJiraTasks('CEO')).toBe(false);
    expect(canReadJiraTasks('Candidate')).toBe(false);
  });

  it('validates HTTPS connection configuration', () => {
    const request = {
      siteUrl: 'https://example.atlassian.net',
      projectKey: 'HR',
      expectedConfigurationVersion: 0,
    };

    expect(validConnectionRequest(request)).toBe(true);
    expect(validConnectionRequest({
      ...request,
      siteUrl: 'http://example.atlassian.net',
    })).toBe(false);
    expect(validConnectionRequest({
      ...request,
      siteUrl: 'https://user:secret@example.atlassian.net',
    })).toBe(false);
  });

  it('requires exactly one account lookup method', () => {
    expect(validAccountQuery({ query: 'Alex' })).toBe(true);
    expect(validAccountQuery({ accountId: 'abc:123' })).toBe(true);
    expect(validAccountQuery({})).toBe(false);
    expect(validAccountQuery({
      query: 'Alex',
      accountId: 'abc',
    })).toBe(false);
  });

  it('validates lookup pagination', () => {
    expect(validAccountQuery({
      query: 'Alex', startAt: 1000,
    })).toBe(true);

    expect(validAccountQuery({
      query: 'Alex', startAt: 1001,
    })).toBe(false);

    expect(validAccountQuery({
      accountId: 'abc', startAt: 1,
    })).toBe(false);
  });

  it('rejects invalid search text', () => {
    expect(validAccountQuery({ query: 'a' })).toBe(false);
    expect(validAccountQuery({ query: 'a'.repeat(201) })).toBe(false);
    expect(validAccountQuery({ query: 'ab\ncd' })).toBe(false);
  });

  it('requires consistent mapping verification', () => {
    const request = {
      jiraAccountId: 'abc:123',
      verificationMethod: 'AuthorizedLookup' as const,
      expectedConfigurationVersion: 1,
      expectedMappingVersion: 0,
      externalVerificationConfirmed: false,
    };

    expect(validMappingRequest(request)).toBe(true);

    expect(validMappingRequest({
      ...request,
      externalVerificationConfirmed: true,
    })).toBe(false);

    expect(validMappingRequest({
      ...request,
      verificationMethod: 'ExternalVerification',
    })).toBe(false);

    expect(validMappingRequest({
      ...request,
      verificationMethod: 'ExternalVerification',
      externalVerificationConfirmed: true,
    })).toBe(true);
  });

  it('requires a valid mapping configuration version', () => {
    expect(validMappingRequest({
      jiraAccountId: 'abc',
      verificationMethod: 'AuthorizedLookup',
      expectedConfigurationVersion: 0,
      expectedMappingVersion: 0,
      externalVerificationConfirmed: false,
    })).toBe(false);
  });

  it('allows only authorized HR project sync', () => {
    const request = {
      scope: 'Project' as const,
      expectedConfigurationVersion: 1,
    };

    expect(validSyncRequest('HRManager', true, request)).toBe(true);
    expect(validSyncRequest('HRManager', false, request)).toBe(false);
    expect(validSyncRequest('Employee', false, request)).toBe(false);
    expect(validSyncRequest('CEO', true, request)).toBe(false);
  });

  it('requires employee mapping version for own sync', () => {
    const request = {
      scope: 'Employee' as const,
      expectedConfigurationVersion: 1,
      expectedMappingVersion: 2,
    };

    expect(validSyncRequest('Employee', false, request)).toBe(true);

    expect(validSyncRequest('Employee', false, {
      ...request,
      expectedMappingVersion: null,
    })).toBe(false);

    expect(validSyncRequest('HRManager', true, request)).toBe(false);
  });

  it('rejects HR project sync containing a mapping version', () => {
    expect(validSyncRequest('HRManager', true, {
      scope: 'Project',
      expectedConfigurationVersion: 1,
      expectedMappingVersion: 2,
    })).toBe(false);
  });

  it('allows HTTPS issue links with matching issue key', () => {
    expect(safeJiraUrl(
      'https://example.atlassian.net/browse/HR-12',
      'HR-12',
    )).toBe('https://example.atlassian.net/browse/HR-12');
  });

  it('rejects unsafe or mismatched issue links', () => {
    expect(safeJiraUrl('javascript:alert(1)', 'HR-12')).toBeNull();

    expect(safeJiraUrl(
      'http://example.atlassian.net/browse/HR-12',
      'HR-12',
    )).toBeNull();

    expect(safeJiraUrl(
      'https://example.atlassian.net/browse/HR-99',
      'HR-12',
    )).toBeNull();
  });
});
