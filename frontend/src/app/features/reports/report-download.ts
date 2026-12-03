import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { ReportResponse, ReportType } from './report.models';
import { reportError } from './report-view';

const csvMediaType = /^text\/csv(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i;

function safeFilename(name: string): boolean {
  return /^[^ .].*\.csv$/iu.test(name) && name.length <= 150 &&
    !/[\p{Cc}\p{Cf}<>:"/\\|?*%]/u.test(name) &&
    !/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name);
}

export function csvFilename(disposition: string | null, type: ReportType): string {
  const fallback = 'nexahr-' + type + '-report.csv';
  if (!disposition || !/^attachment\s*(?:;|$)/i.test(disposition) || /[\r\n\0]/.test(disposition)) return fallback;

  const parameters = new Map<string, string>();
  const entries = disposition.matchAll(/;\s*([\w*-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;"]*))/g);
  for (const [, key, quoted, bare] of entries) {
    const name = key.toLowerCase();
    if (parameters.has(name)) return fallback;
    parameters.set(name, quoted !== undefined ? quoted : bare.trim());
  }

  const extended = parameters.get('filename*');
  if (extended !== undefined) {
    const encoded = /^UTF-8'[a-z0-9-]*'(.+)$/i.exec(extended)?.[1];
    try {
      const decoded = encoded ? decodeURIComponent(encoded) : '';
      if (safeFilename(decoded)) return decoded;
    } catch {
      // A malformed extended filename falls back to the ordinary parameter.
    }
  }
  const ordinary = parameters.get('filename');
  return ordinary && safeFilename(ordinary) ? ordinary : fallback;
}

export async function verifyCsv(
  response: HttpResponse<Blob>, type: ReportType, projection: ReportResponse['projection'],
): Promise<Blob> {
  const body = response.body;
  if (!body || !csvMediaType.test(response.headers.get('Content-Type')?.trim() ?? '') ||
      (body.type && !csvMediaType.test(body.type))) throw new Error('Unexpected CSV content type');

  // API-151 writes these metadata records first. Check the BOM and metadata without changing the Blob.
  const prefix = `"Report type","${type}"\r\n"Projection","${projection}"\r\n`;
  const bytes = new Uint8Array(await body.slice(0, 3 + prefix.length).arrayBuffer());
  if (bytes[0] !== 0xef || bytes[1] !== 0xbb || bytes[2] !== 0xbf ||
      new TextDecoder().decode(bytes.subarray(3)) !== prefix) throw new Error('Unexpected CSV metadata');
  return body;
}

export function initiateCsvDownload(document: Document, blob: Blob, filename: string): void {
  const anchor = document.createElement('a');
  const urls = URL;
  const url = urls.createObjectURL(blob);
  try {
    anchor.href = url;
    anchor.download = filename;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    // Allow the browser to consume the URL after the click.
    setTimeout(() => urls.revokeObjectURL(url), 1000);
  }
}

export async function exportError(error: unknown): Promise<string> {
  if (!(error instanceof HttpErrorResponse)) return 'The response could not be downloaded as a report CSV.';
  let failure = error;
  if (error.error instanceof Blob && error.error.size <= 16384 &&
      /^application\/(?:json|problem\+json)(?:\s*;|$)/i.test(error.error.type)) {
    try {
      const decoded: unknown = JSON.parse(await error.error.text());
      failure = new HttpErrorResponse({ status: error.status, error: decoded });
    } catch {
      // Keep the original status when there is no usable JSON error body.
    }
  }
  if (error.status === 0 || [400, 401, 403, 404, 503].includes(error.status)) return reportError(failure);
  return 'The CSV export could not be completed. Try again.';
}
