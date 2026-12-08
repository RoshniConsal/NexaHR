import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  auditCsvFilename,
  downloadAuditCsv,
  isValidAuditCsv,
} from './audit-csv';

const HEADER = [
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

function csv(
  content: string,
  type = 'text/csv',
): Blob {
  return new Blob([content], { type });
}

describe('Audit CSV security', () => {
  it.each([
    HEADER,
    `${HEADER}\n`,
    `${HEADER}\r\n`,
    `\uFEFF${HEADER}\r\n`,
    `${HEADER}\nexample-record`,
  ])('accepts a recognized CSV header', async content => {
    expect(
      await isValidAuditCsv(csv(content)),
    ).toBe(true);
  });

  it.each([
    'text/csv',
    'text/csv; charset=utf-8',
    'TEXT/CSV',
  ])('accepts CSV MIME type %s', async type => {
    expect(
      await isValidAuditCsv(csv(HEADER, type)),
    ).toBe(true);
  });

  it.each([
    'application/json',
    'text/html',
    'text/plain',
    'application/octet-stream',
    'application/pdf',
    '',
  ])('rejects unexpected MIME type %s', async type => {
    expect(
      await isValidAuditCsv(csv(HEADER, type)),
    ).toBe(false);
  });

  it.each([
    null,
    undefined,
    {},
    [],
    123,
    'CSV content',
  ])('rejects non-Blob values', async value => {
    expect(
      await isValidAuditCsv(value),
    ).toBe(false);
  });

  it('rejects an empty CSV file', async () => {
    expect(
      await isValidAuditCsv(csv('')),
    ).toBe(false);
  });

  it.each([
    'WrongHeader',
    '<html>Unauthorized</html>',
    '{"error":"Forbidden"}',
    HEADER.replace('EventId', 'UnknownId'),
    `${HEADER},UnexpectedColumn`,
    HEADER.replace(',CorrelationId', ''),
    `\n${HEADER}`,
    HEADER.toLowerCase(),
  ])('rejects an unexpected CSV header', async content => {
    expect(
      await isValidAuditCsv(csv(content)),
    ).toBe(false);
  });

  it('rejects files above the configured limit', async () => {
    const blob = new Blob([
      HEADER,
      '\n',
      new Uint8Array(16 * 1024 * 1024),
    ], {
      type: 'text/csv',
    });

    expect(
      await isValidAuditCsv(blob),
    ).toBe(false);
  });

  it('rejects a failed Blob read', async () => {
    const blob = csv(HEADER);

    const spy = vi.spyOn(blob, 'slice')
      .mockImplementation(() => {
        throw new Error('Read failure');
      });

    try {
      expect(
        await isValidAuditCsv(blob),
      ).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('Audit CSV filename', () => {
  it('uses a predictable safe filename', () => {
    expect(
      auditCsvFilename(
        new Date('2026-12-02T10:00:00Z'),
      ),
    ).toBe('audit-events-20261202.csv');
  });

  it('uses the UTC date', () => {
    expect(
      auditCsvFilename(
        new Date('2026-12-02T01:00:00+05:30'),
      ),
    ).toBe('audit-events-20261201.csv');
  });

  it('uses only the expected filename format', () => {
    expect(auditCsvFilename()).toMatch(
      /^audit-events-\d{8}\.csv$/,
    );
  });
});

describe('Audit CSV browser download', () => {
  it('requests download and cleans up the object URL', () => {
    vi.useFakeTimers();

    const create = vi.fn(
      () => 'blob:hr360-audit-test',
    );

    const revoke = vi.fn();

    const createDescriptor =
      Object.getOwnPropertyDescriptor(
        URL, 'createObjectURL',
      );

    const revokeDescriptor =
      Object.getOwnPropertyDescriptor(
        URL, 'revokeObjectURL',
      );

    let clicked: HTMLAnchorElement | null = null;

    const click = vi.spyOn(
      HTMLAnchorElement.prototype,
      'click',
    ).mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked = this;

      expect(this.isConnected).toBe(true);
      expect(this.download).toMatch(
        /^audit-events-\d{8}\.csv$/,
      );
      expect(this.href).toBe(
        'blob:hr360-audit-test',
      );
      expect(this.rel).toBe(
        'noopener noreferrer',
      );
    });

    try {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: create,
      });

      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: revoke,
      });

      const blob = csv(HEADER);

      downloadAuditCsv(blob);

      expect(create).toHaveBeenCalledOnce();
      expect(create).toHaveBeenCalledWith(blob);
      expect(click).toHaveBeenCalledOnce();
      expect(clicked).not.toBeNull();

      expect(
        (clicked as HTMLAnchorElement | null)
          ?.isConnected,
      ).toBe(false);

      expect(revoke).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1000);

      expect(revoke).toHaveBeenCalledOnce();

      expect(revoke).toHaveBeenCalledWith(
        'blob:hr360-audit-test',
      );
    } finally {
      click.mockRestore();

      if (createDescriptor) {
        Object.defineProperty(
          URL, 'createObjectURL', createDescriptor,
        );
      } else {
        Reflect.deleteProperty(
          URL, 'createObjectURL',
        );
      }

      if (revokeDescriptor) {
        Object.defineProperty(
          URL, 'revokeObjectURL', revokeDescriptor,
        );
      } else {
        Reflect.deleteProperty(
          URL, 'revokeObjectURL',
        );
      }

      vi.useRealTimers();
    }
  });
});
