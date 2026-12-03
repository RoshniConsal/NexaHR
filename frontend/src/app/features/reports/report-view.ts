import { HttpErrorResponse } from '@angular/common/http';
import { ReportCell, ReportColumn, ReportResponse, ReportType, hiringStages } from './report.models';

export const businessZone = 'Asia/Colombo';
const businessDateFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: businessZone, year: 'numeric', month: '2-digit', day: '2-digit',
});
const timestampFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: businessZone, dateStyle: 'medium', timeStyle: 'short',
});
const wholeDateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', dateStyle: 'medium' });
const numberFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 10 });

export function businessToday(): string {
  const parts = businessDateFormat.formatToParts(new Date());
  return ['year', 'month', 'day'].map((key) => parts.find((part) => part.type === key)?.value).join('-');
}

export function validBusinessDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value <= '0001-01-01' || value >= '9999-12-31') return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function displayCell(value: ReportCell | undefined, type: ReportColumn['dataType']): string {
  if (value == null) return '—';
  switch (type) {
    case 'date':
      return typeof value === 'string' && validBusinessDate(value)
        ? wholeDateFormat.format(new Date(value + 'T00:00:00Z')) : '—';
    case 'datetime':
      return typeof value === 'string' && Number.isFinite(Date.parse(value))
        ? timestampFormat.format(new Date(value)) : '—';
    case 'boolean': return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : '—';
    case 'number': return typeof value === 'number' && Number.isFinite(value) ? numberFormat.format(value) : '—';
    default: return typeof value === 'string' ? value : '—';
  }
}

const metricKeys: Record<ReportType, readonly string[]> = {
  hiring: ['totalApplications', 'scheduledInterviewRounds', 'openVacancies', 'unfilledOpenings', ...hiringStages.map((s) => 'stage_' + s)],
  workforce: ['activeEmployees', 'activeHr', 'activeHeadcount', 'activeCeo'],
  attendance: ['attendanceSessions', 'employeesWithAttendance', 'employees', 'clockedIn', 'clockedOut', 'incomplete',
    'late', 'approvedLeaveExceptions', 'nonWorkingDaySessions', 'onApprovedLeave', 'notClockedIn', 'nonWorkingDay'],
  leave: ['totalRequests', 'pending', 'approved', 'rejected', 'cancelled', 'paidRequests', 'unpaidRequests',
    'approvedWorkingDays', 'approvedPaidDays', 'approvedUnpaidDays', 'pendingCancellations', 'approvalDebitedDays',
    'cancellationRestoredDays', 'netDebitedDays'],
};

const aggregateColumns = ['metric', 'label', 'value', 'definition'];
const detailedColumns: Record<ReportType, readonly string[]> = {
  hiring: ['vacancyTitle', 'departmentName', 'candidateName', 'stage', 'appliedAtUtc', 'updatedAtUtc', 'scheduledInterviewRounds'],
  workforce: ['fullName', 'role', 'employeeNumber', 'departmentName', 'designation', 'employmentType', 'joiningDate', 'status'],
  attendance: ['employeeNumber', 'fullName', 'departmentName', 'businessDate', 'clockInAtUtc', 'clockOutAtUtc', 'status',
    'isWorkingDay', 'isLate', 'isAttendanceOnApprovedLeave', 'calendarPolicyVersion', 'isOnApprovedLeave', 'hasAttendanceException'],
  leave: ['employeeNumber', 'fullName', 'departmentName', 'leaveType', 'leaveYear', 'startDate', 'endDate',
    'requestedDays', 'isPaid', 'status', 'requiresRevalidation', 'remainingDays', 'cancellationPending'],
};

function hasExactly(keys: readonly string[], allowed: readonly string[]): boolean {
  return keys.length === allowed.length && new Set(keys).size === allowed.length && keys.every((key) => allowed.includes(key));
}

export function reportProjection(response: ReportResponse, type: ReportType, ceo: boolean): ReportResponse | null {
  if (response?.reportType !== type || response.projection !== (ceo ? 'aggregate' : 'detailed')) return null;
  const metrics = response.metrics.filter((metric) => metricKeys[type].includes(metric.key));
  if (ceo) {
    if (!hasExactly(response.columns.map((column) => column.key), aggregateColumns) ||
        response.rows.some((row) => !hasExactly(Object.keys(row), aggregateColumns) ||
          typeof row['metric'] !== 'string' || !metricKeys[type].includes(row['metric']) ||
          (row['value'] !== null && typeof row['value'] !== 'number'))) return null;

    // Use the corresponding backend metric as the source of descriptive text for aggregate rows.
    const byKey = new Map(metrics.map((metric) => [metric.key, metric]));
    const rows = response.rows.flatMap((row) => {
      const metric = byKey.get(String(row['metric']));
      return metric ? [{ label: metric.label, value: row['value'], definition: metric.definition }] : [];
    });
    const columns: readonly ReportColumn[] = [
      { key: 'label', label: 'Metric', dataType: 'string' },
      { key: 'value', label: 'Value', dataType: 'number' },
      { key: 'definition', label: 'Definition', dataType: 'string' },
    ];
    return { ...response, metrics, rows, columns };
  }
  return { ...response, metrics,
    columns: response.columns.filter((column) => detailedColumns[type].includes(column.key) && column.dataType !== 'guid'),
  };
}

export function reportError(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return 'Could not load this report. Try again.';
  const detail = error.error?.message;
  const message = typeof detail === 'string' && detail.length <= 300 ? detail : '';
  switch (error.status) {
    case 0: return 'Unable to connect. Check your connection and try again.';
    case 400: return message || 'Check the report filters and try again.';
    case 401: return 'Sign in to view reports.';
    case 403: return 'You do not have access to this report.';
    case 404: return message || 'The selected report or filter is unavailable.';
    case 503: return message || 'The report service is temporarily unavailable.';
    default: return 'Could not load this report. Try again.';
  }
}
