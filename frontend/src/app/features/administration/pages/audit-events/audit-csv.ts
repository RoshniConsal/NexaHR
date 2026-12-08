const AUDIT_CSV_HEADER = [
  'EventId',
  'ActorUserId',
  'ActorRole',
  'Module',
  'Action',
  'EntityType',
  'EntityId',
  'Outcome',
  'CreatedAtUtc',
  'CorrelationId',
].join(',');

const MAX_CSV_BYTES = 16 * 1024 * 1024;

export async function isValidAuditCsv(
  value: unknown,
): Promise<boolean> {
  if (
    !(value instanceof Blob) ||
    value.size === 0 ||
    value.size > MAX_CSV_BYTES
  ) {
    return false;
  }

  const mediaType = value.type
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (mediaType !== 'text/csv') {
    return false;
  }

  try {
    const prefix = await value
      .slice(0, 512)
      .text();

    const header = prefix
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/, 1)[0];

    return header === AUDIT_CSV_HEADER;
  } catch {
    return false;
  }
}

export function auditCsvFilename(
  date: Date = new Date(),
): string {
  const day = date
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '');

  return `audit-events-${day}.csv`;
}

export function downloadAuditCsv(
  blob: Blob,
): void {
  const url = URL.createObjectURL(blob);

  let anchor: HTMLAnchorElement | null = null;

  try {
    anchor = document.createElement('a');

    anchor.href = url;
    anchor.download = auditCsvFilename();
    anchor.rel = 'noopener noreferrer';
    anchor.hidden = true;

    document.body.appendChild(anchor);

    anchor.click();
  } finally {
    anchor?.remove();

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
}
