import { OfferDocumentResponse } from './offer.models';

function attachmentParameters(disposition: string): ReadonlyMap<string, string> {
  const parameters = new Map<string, string>();
  const pattern = /;\s*([^;="\s]+)\s*=\s*(?:"((?:\\.|[^"\\])*)"|([^;"]*))(?=\s*(?:;|$))/g;
  for (const [, key, quoted, unquoted] of disposition.matchAll(pattern)) {
    const name = key.toLowerCase();
    if (!parameters.has(name)) {
      parameters.set(name, quoted?.replace(/\\(.)/g, '$1') ?? unquoted.trim());
    }
  }
  return parameters;
}

export function offerDocumentFilename(disposition: string | null, version: number): string {
  const fallback = `NexaHR-Offer-v${version}.txt`;
  if (!disposition || !/^\s*attachment\s*(?:;|$)/i.test(disposition)) return fallback;

  const parameters = attachmentParameters(disposition);
  let name = parameters.get('filename');
  const encoded = parameters.get('filename*');
  const utf8 = encoded && /^UTF-8'[^']*'(.*)$/i.exec(encoded);
  if (utf8) {
    try {
      name = decodeURIComponent(utf8[1]);
    } catch {
      // Use the regular filename if the extended parameter is malformed.
    }
  }
  const basename = name?.split(/[\\/]/).at(-1)?.normalize('NFKC');
  if (!basename || !/\.txt$/i.test(basename)) return fallback;
  const stem = basename.slice(0, -4).replace(/[^\p{L}\p{N} _.-]/gu, '_').trim()
    .replace(/^[. ]+|[. ]+$/g, '').slice(0, 120);
  if (!/[\p{L}\p{N}]/u.test(stem) || /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(stem)) {
    return fallback;
  }
  return stem + '.txt';
}

export function saveOfferDocument(document: Document, response: OfferDocumentResponse, version: number): void {
  const blob = response.body;
  const contentType = response.headers.get('Content-Type') ?? blob?.type;
  if (!blob?.size || !contentType || !/^text\/plain\s*(?:;|$)/i.test(contentType) ||
      (blob.type && !/^text\/plain\s*(?:;|$)/i.test(blob.type))) {
    throw new Error('Invalid offer document response');
  }

  const filename = offerDocumentFilename(response.headers.get('Content-Disposition'), version);
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Let the browser consume the object URL before releasing it.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
